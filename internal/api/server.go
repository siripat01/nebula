// Package api implements the Nebula HTTP API from api/openapi.yaml.
package api

import (
	"context"
	"errors"
	"net/http"
	"sync/atomic"
	"time"

	"sigs.k8s.io/controller-runtime/pkg/client"
)

var errNotImplemented = errors.New("not implemented")

// Ensure that Server implements [StrictServerInterface].
var _ StrictServerInterface = (*Server)(nil)

// ChatDeployment implements [StrictServerInterface].
func (s *Server) ChatDeployment(_ context.Context, _ ChatDeploymentRequestObject) (ChatDeploymentResponseObject, error) {
	return nil, errNotImplemented
}

// CreateDeployment implements [StrictServerInterface].
func (s *Server) CreateDeployment(_ context.Context, _ CreateDeploymentRequestObject) (CreateDeploymentResponseObject, error) {
	return nil, errNotImplemented
}

// GetDeploymentMetrics implements [StrictServerInterface].
func (s *Server) GetDeploymentMetrics(_ context.Context, _ GetDeploymentMetricsRequestObject) (GetDeploymentMetricsResponseObject, error) {
	return nil, errNotImplemented
}

// GetSpendSummary implements [StrictServerInterface].
func (s *Server) GetSpendSummary(_ context.Context, _ GetSpendSummaryRequestObject) (GetSpendSummaryResponseObject, error) {
	return nil, errNotImplemented
}

// Server implements [StrictServerInterface].
type Server struct {
	reader client.Reader // the cache in production, a fake client in tests
	now    func() time.Time

	// TODO 1: add a field `ready` that main's goroutine writes and every
	ready atomic.Bool
	// /readyz request reads, at the same time. Which type from sync/atomic?
}

// MarkReady tells /readyz that the cache has synced, so reads are answered
// from a full copy of the cluster.
func (s *Server) MarkReady() {
	// TODO 2: one line.
	s.ready.Store(true)
}

// NewHandler returns the HTTP handler for the whole API.
func NewHandler(s *Server) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", ok)
	mux.HandleFunc("GET /readyz", s.readyz)

	strict := NewStrictHandlerWithOptions(s, nil, StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  requestError,
		ResponseErrorHandlerFunc: responseError,
	})

	// HandlerFromMux would answer a bad path or query parameter with text/plain;
	// requestError keeps those answers in problem+json too.
	HandlerWithOptions(strict, StdHTTPServerOptions{
		BaseRouter:       mux,
		ErrorHandlerFunc: requestError,
	})

	return mux
}

// NewServer returns a Server that reads Kubernetes objects through r.
func NewServer(r client.Reader) *Server {
	return &Server{reader: r, now: time.Now}
}

// readyz answers 200 "ok" once the cache has synced, and until then
// 503 "cache not synced", so Kubernetes sends no traffic to this pod yet.
func (s *Server) readyz(w http.ResponseWriter, r *http.Request) {
	// TODO 3: not ready → 503 with the text "cache not synced" (look at how
	// ok writes its answer: header, status, body). Ready → call ok(w, r).
	if !s.ready.Load() {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte("cache not synced"))
		return
	}
	ok(w, r)
}

func ok(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("ok"))
}
