package api

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
)

// problemTypeBase matches the mock API, so clients see the same problem types from both.
const problemTypeBase = "https://nebula.example.com/problems/"

// writeProblem writes an RFC 9457 application/problem+json response.
func writeProblem(w http.ResponseWriter, status int, slug, title, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(Problem{
		Type:   problemTypeBase + slug,
		Title:  title,
		Status: status,
		Detail: detail,
	})
}

// requestError answers a request the server could not parse. The detail is
// safe to show: it only describes what the client sent.
func requestError(w http.ResponseWriter, _ *http.Request, err error) {
	writeProblem(w, http.StatusBadRequest, "invalid-request", "Invalid request", err.Error())
}

// responseError answers an error returned by a handler. Internal errors are
// logged in full and reach the client only as a generic message.
func responseError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, errNotImplemented) {
		writeProblem(w, http.StatusNotImplemented, "not-implemented", "Not implemented",
			r.Method+" "+r.URL.Path+" is not implemented yet")
		return
	}

	slog.ErrorContext(r.Context(), "handler failed", "method", r.Method, "path", r.URL.Path, "err", err)
	writeProblem(w, http.StatusInternalServerError, "internal", "Internal error",
		"Something went wrong on the server.")
}

func badRequest(detail string) BadRequestApplicationProblemPlusJSONResponse {
	p := Problem{
		Type:   problemTypeBase + "invalid-request",
		Title:  "Invalid request",
		Status: http.StatusBadRequest,
		Detail: detail,
	}

	return BadRequestApplicationProblemPlusJSONResponse(p)
}

func conflict(detail string) ConflictApplicationProblemPlusJSONResponse {
	return ConflictApplicationProblemPlusJSONResponse(Problem{
		Type:   problemTypeBase + "conflict",
		Title:  "Already exists",
		Status: http.StatusConflict,
		Detail: detail,
	})
}

func unavailable() UnavailableApplicationProblemPlusJSONResponse {
	p := Problem{
		Type:   problemTypeBase + "unavailable",
		Title:  "Service unavailable",
		Status: http.StatusServiceUnavailable,
		Detail: "The API is starting up. Try again shortly.",
	}

	return UnavailableApplicationProblemPlusJSONResponse(p)
}

func notFound(detail string) NotFoundApplicationProblemPlusJSONResponse {
	return NotFoundApplicationProblemPlusJSONResponse(Problem{
		Type:   problemTypeBase + "not-found",
		Title:  "Not found",
		Status: http.StatusNotFound,
		Detail: detail,
	})
}
