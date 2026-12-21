package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// serve sends one request through the full API handler, in memory.
func serve(t *testing.T, method, target, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	NewHandler(&Server{}).ServeHTTP(rec, req)
	return rec
}

// decodeProblem checks the response is problem+json and returns its body.
func decodeProblem(t *testing.T, rec *httptest.ResponseRecorder) Problem {
	t.Helper()
	if got := rec.Header().Get("Content-Type"); got != "application/problem+json" {
		t.Fatalf("Content-Type = %q, want %q", got, "application/problem+json")
	}
	var p Problem
	if err := json.NewDecoder(rec.Body).Decode(&p); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	if p.Status != rec.Code {
		t.Errorf("body status = %d, but HTTP status = %d", p.Status, rec.Code)
	}
	return p
}

func TestProbes(t *testing.T) {
	tests := []struct {
		name     string
		path     string
		ready    bool // whether MarkReady was called (the cache has synced)
		wantCode int
		wantBody string
	}{
		// Liveness never depends on the cache: a restart would not help it sync.
		{"healthz before sync", "/healthz", false, http.StatusOK, "ok"},
		{"healthz after sync", "/healthz", true, http.StatusOK, "ok"},
		// Readiness keeps traffic away until reads can be answered.
		{"readyz before sync", "/readyz", false, http.StatusServiceUnavailable, "cache not synced"},
		{"readyz after sync", "/readyz", true, http.StatusOK, "ok"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := &Server{}
			if tt.ready {
				s.MarkReady()
			}
			rec := httptest.NewRecorder()
			NewHandler(s).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tt.path, nil))
			if rec.Code != tt.wantCode {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantCode)
			}
			if got := rec.Body.String(); got != tt.wantBody {
				t.Errorf("body = %q, want %q", got, tt.wantBody)
			}
		})
	}
}

func TestErrorsAreProblems(t *testing.T) {
	tests := []struct {
		name       string
		method     string
		target     string
		body       string
		wantStatus int
		wantType   string
		wantTitle  string
	}{
		{
			name:       "stub handler",
			method:     http.MethodGet,
			target:     "/api/v1/projects/demo/spend/summary",
			wantStatus: http.StatusNotImplemented,
			wantType:   problemTypeBase + "not-implemented",
			wantTitle:  "Not implemented",
		},
		{
			name:       "bad query parameter",
			method:     http.MethodGet,
			target:     "/api/v1/projects?limit=abc",
			wantStatus: http.StatusBadRequest,
			wantType:   problemTypeBase + "invalid-request",
			wantTitle:  "Invalid request",
		},
		{
			name:       "bad JSON body",
			method:     http.MethodPost,
			target:     "/api/v1/projects/demo/deployments",
			body:       "{not json",
			wantStatus: http.StatusBadRequest,
			wantType:   problemTypeBase + "invalid-request",
			wantTitle:  "Invalid request",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(t, tt.method, tt.target, tt.body)
			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			p := decodeProblem(t, rec)
			if p.Type != tt.wantType {
				t.Errorf("type = %q, want %q", p.Type, tt.wantType)
			}
			if p.Title != tt.wantTitle {
				t.Errorf("title = %q, want %q", p.Title, tt.wantTitle)
			}
			if p.Detail == "" {
				t.Error("detail is empty")
			}
		})
	}
}

func TestInternalErrorHidesDetail(t *testing.T) {
	secret := errors.New("dial tcp 10.0.3.17:5432: connection refused")
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects", nil)
	rec := httptest.NewRecorder()

	responseError(rec, req, secret)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusInternalServerError)
	}
	p := decodeProblem(t, rec)
	if strings.Contains(p.Detail, "10.0.3.17") {
		t.Errorf("detail leaks the internal error: %q", p.Detail)
	}
}
