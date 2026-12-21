package fakellm

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const streamBody = `{"model":"tiny","stream":true,"messages":[{"role":"user","content":"say hi please"}]}`

// response is what post gives back. The body is already closed for you when
// the test ends, so the tests never have to.
type response struct {
	StatusCode int
	Header     http.Header
	Body       io.Reader
}

// post sends a chat request to a fake-llm with cfg and returns the response.
func post(t *testing.T, cfg Config, body string) response {
	t.Helper()
	srv := httptest.NewServer(NewHandler(cfg))
	t.Cleanup(srv.Close)
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL+"/v1/chat/completions", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return response{StatusCode: resp.StatusCode, Header: resp.Header, Body: resp.Body}
}

// TODO (yours): TestChatStreamsTheReply. Post streamBody to
// Config{Reply: "Hello fake world"}, then read the stream back:
//
//   - status 200 and Content-Type "text/event-stream"
//   - bufio.NewScanner(resp.Body); for each line that starts with "data: ":
//     if the rest is "[DONE]", remember that and stop;
//     else json.Unmarshal it into a chunk
//   - join every choice's Delta.Content: it must equal "Hello fake world"
//   - the first chunk's role is "assistant"; every chunk's Model is "tiny"
//   - one chunk has Usage: completion_tokens 3, prompt_tokens 3 ("say hi please")
//   - [DONE] came last
//
// Write it first: it fails until TODOs 1–7 work, and tells you which part is wrong.

func TestChatStreamsTheReply(t *testing.T) {
	resp := post(t, Config{Reply: "Hello fake world"}, streamBody)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if got := resp.Header.Get("Content-Type"); got != "text/event-stream" {
		t.Errorf("Content-Type = %q, want text/event-stream", got)
	}

	var chunks []chunk
	var reply strings.Builder
	done := false
	scanner := bufio.NewScanner(resp.Body) // reads the body one line at a time
	for scanner.Scan() {
		data, isEvent := strings.CutPrefix(scanner.Text(), "data: ")
		if !isEvent {
			continue // the blank line between events
		}
		if data == "[DONE]" {
			done = true
			break
		}
		var c chunk
		if err := json.Unmarshal([]byte(data), &c); err != nil {
			t.Fatalf("event %q is not JSON: %v", data, err)
		}
		chunks = append(chunks, c)
		for _, ch := range c.Choices {
			reply.WriteString(ch.Delta.Content) // glue the words back together
		}
	}

	if !done {
		t.Error("the stream did not end with data: [DONE]")
	}
	if got := reply.String(); got != "Hello fake world" {
		t.Errorf("reply = %q, want %q", got, "Hello fake world")
	}
	if got := chunks[0].Choices[0].Delta.Role; got != "assistant" {
		t.Errorf("first role = %q, want assistant", got)
	}
	last := chunks[len(chunks)-1]
	if last.Usage == nil || last.Usage.CompletionTokens != 3 || last.Usage.PromptTokens != 3 {
		t.Errorf("usage = %+v, want 3 prompt and 3 completion tokens", last.Usage)
	}
}

func TestHealth(t *testing.T) {
	rec := httptest.NewRecorder()
	NewHandler(Config{}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	if rec.Code != http.StatusOK {
		t.Errorf("status = %d, want 200", rec.Code)
	}
}

func TestChatRejectsBadRequests(t *testing.T) {
	tests := []struct {
		name, body string
	}{
		{"not JSON", `{`},
		{"not streaming", `{"stream":false,"messages":[]}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := post(t, Config{Reply: "hi"}, tt.body)
			if resp.StatusCode != http.StatusBadRequest {
				t.Errorf("status = %d, want 400", resp.StatusCode)
			}
		})
	}
}

// The first event must wait at least the TTFT. A lower bound only: a slow
// machine can make it later, never earlier.
func TestChatWaitsTTFT(t *testing.T) {
	const ttft = 80 * time.Millisecond
	start := time.Now()
	resp := post(t, Config{Reply: "one two", TTFT: ttft}, streamBody)
	line, err := bufio.NewReader(resp.Body).ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	if got := time.Since(start); got < ttft {
		t.Errorf("first event after %v, want at least %v", got, ttft)
	}
	if !strings.HasPrefix(line, "data: ") {
		t.Errorf("first line = %q, want a data: event", line)
	}
}

// 10 tokens at 100 per second: 9 gaps of 10ms between them, so at least 90ms.
func TestChatKeepsThePace(t *testing.T) {
	start := time.Now()
	resp := post(t, Config{Reply: "a b c d e f g h i j", TokensPerSecond: 100}, streamBody)
	body := new(strings.Builder)
	if _, err := bufio.NewReader(resp.Body).WriteTo(body); err != nil {
		t.Fatal(err)
	}
	if got := time.Since(start); got < 90*time.Millisecond {
		t.Errorf("stream took %v, want at least 90ms", got)
	}
	if !strings.HasSuffix(body.String(), "data: [DONE]\n\n") {
		t.Errorf("stream does not end with data: [DONE]; it ends %q", tail(body.String()))
	}
}

// A client that leaves must stop the stream at once, not after the whole reply.
// The chat proxy (Lesson 10b) relies on this to free a model server on Stop.
func TestChatStopsWhenTheClientLeaves(t *testing.T) {
	cfg := Config{Reply: strings.Repeat("word ", 100), TokensPerSecond: 2} // 50s if it never stops
	handlerDone := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer close(handlerDone)
		NewHandler(cfg).ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)

	ctx, cancel := context.WithCancel(t.Context())
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, srv.URL+"/v1/chat/completions", strings.NewReader(streamBody))
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if _, err := bufio.NewReader(resp.Body).ReadString('\n'); err != nil {
		t.Fatal(err)
	}
	cancel() // the user pressed Stop

	select {
	case <-handlerDone:
	case <-time.After(time.Second):
		t.Fatal("handler still streaming 1s after the client left")
	}
}

func tail(s string) string {
	if len(s) > 40 {
		return s[len(s)-40:]
	}
	return s
}
