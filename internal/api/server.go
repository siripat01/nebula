// Package api implements the Nebula HTTP API from api/openapi.yaml.
package api

import (
	"context"
	"errors"
	"net/http"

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

// GetDeployment implements [StrictServerInterface].
func (s *Server) GetDeployment(_ context.Context, _ GetDeploymentRequestObject) (GetDeploymentResponseObject, error) {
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

// ListClusters implements [StrictServerInterface].
func (s *Server) ListClusters(_ context.Context, _ ListClustersRequestObject) (ListClustersResponseObject, error) {
	return nil, errNotImplemented
}

// ListDeployments implements [StrictServerInterface].
func (s *Server) ListDeployments(_ context.Context, _ ListDeploymentsRequestObject) (ListDeploymentsResponseObject, error) {
	return nil, errNotImplemented
}

// ListWorkloads implements [StrictServerInterface].
func (s *Server) ListWorkloads(_ context.Context, _ ListWorkloadsRequestObject) (ListWorkloadsResponseObject, error) {
	return nil, errNotImplemented
}

// Server implements [StrictServerInterface].
type Server struct {
	reader client.Reader // the cache in production, a fake client in tests
}

// NewHandler returns the HTTP handler for the whole API.
func NewHandler(s *Server) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", ok)
	mux.HandleFunc("GET /readyz", ok)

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
	return &Server{reader: r}
}

func ok(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("ok"))
}
