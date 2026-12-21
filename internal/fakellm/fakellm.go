// Package fakellm stands in for an OpenAI-compatible model server such as vLLM.
// It streams a fixed reply at a set speed, with no model and no GPU, so tests,
// CI and kind can exercise the whole chat path.
package fakellm

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Config sets what fake-llm answers and how fast.
type Config struct {
	Reply           string        // the text of every answer, streamed one word at a time
	TTFT            time.Duration // wait before the first token: time to first token
	TokensPerSecond float64       // speed after the first token; 0 means no wait
	Model           string        // reported when the request names no model
}

// NewHandler returns the HTTP handler: the routes vLLM serves that Nebula uses.
func NewHandler(cfg Config) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("POST /v1/chat/completions", cfg.chat)
	return mux
}

// chatRequest is the part of an OpenAI chat request that fake-llm reads.
type chatRequest struct {
	Model    string    `json:"model"`
	Messages []message `json:"messages"`
	Stream   bool      `json:"stream"`
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// chunk is one event of an OpenAI chat completions stream.
type chunk struct {
	ID      string   `json:"id"`
	Object  string   `json:"object"` // always "chat.completion.chunk"
	Created int64    `json:"created"`
	Model   string   `json:"model"`
	Choices []choice `json:"choices"`
	Usage   *usage   `json:"usage,omitempty"` // only on the last chunk
}

type choice struct {
	Index        int     `json:"index"`
	Delta        delta   `json:"delta"`
	FinishReason *string `json:"finish_reason"` // null until the last token
}

type delta struct {
	Role    string `json:"role,omitempty"`
	Content string `json:"content,omitempty"`
}

type usage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
	TotalTokens      int `json:"total_tokens"`
}

// newChunk returns a chunk with one choice carrying d.
func newChunk(model string, d delta) chunk {
	return chunk{
		ID:      "chatcmpl-fake",
		Object:  "chat.completion.chunk",
		Created: time.Now().Unix(),
		Model:   model,
		Choices: []choice{{Delta: d}},
	}
}

// tokens splits the reply into words. Every word after the first keeps its
// leading space, as real tokenizers do, so joining the tokens gives the reply back.
func (c Config) tokens() []string {
	words := strings.Fields(c.Reply)
	for i := 1; i < len(words); i++ {
		words[i] = " " + words[i]
	}
	return words
}

// interval is the wait between two tokens.
func (c Config) interval() time.Duration {
	if c.TokensPerSecond <= 0 {
		return 0
	}
	return time.Duration(float64(time.Second) / c.TokensPerSecond)
}

// promptTokens counts the words of every message: a fake but stable count.
func promptTokens(messages []message) int {
	n := 0
	for _, m := range messages {
		n += len(strings.Fields(m.Content))
	}
	return n
}

func (c Config) chat(w http.ResponseWriter, r *http.Request) {
	var req chatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid JSON: "+err.Error(), http.StatusBadRequest)
		return
	}
	if !req.Stream {
		http.Error(w, `fake-llm only streams: send "stream": true`, http.StatusBadRequest)
		return
	}
	model := cmp.Or(req.Model, c.Model)
	tokens := c.tokens()
	use := usage{PromptTokens: promptTokens(req.Messages), CompletionTokens: len(tokens)}
	use.TotalTokens = use.PromptTokens + use.CompletionTokens
	ctx := r.Context()

	f, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	if done := sleep(ctx, c.TTFT); !done {
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	if send(w, f, newChunk(model, delta{Role: "assistant"})) != nil {
		return
	}

	for i, tok := range tokens {
		if i > 0 {
			// wait c.interval(); if sleep says false, return
			if ok := sleep(ctx, c.interval()); !ok {
				return
			}
		}
		if err := send(w, f, newChunk(model, delta{Content: tok})); err != nil {
			return
		}

	}

	last := newChunk(model, delta{})
	stop := "stop"
	last.Choices[0].FinishReason = &stop
	if err := send(w, f, last); err != nil {
		return
	}
	u := newChunk(model, delta{})
	u.Choices = []choice{}
	u.Usage = &use
	if err := send(w, f, u); err != nil {
		return
	}

	_, _ = io.WriteString(w, "data: [DONE]\n\n")
	f.Flush()
}

// send writes v as one server-sent event, "data: <json>\n\n", and flushes it so
// the client gets it now instead of when a buffer fills.
func send(w io.Writer, f http.Flusher, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("marshal: %w", err)
	}
	if _, err := fmt.Fprintf(w, "data: %s\n\n", data); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	f.Flush()
	return nil
}

// sleep waits for d, or until ctx is done, whichever is first. It reports
// whether the whole wait happened. A d of 0 or less returns true at once.
func sleep(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return true
	case <-ctx.Done():
		return false
	}
}
