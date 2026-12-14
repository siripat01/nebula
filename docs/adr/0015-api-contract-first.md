# 0015. OpenAPI contract first, with a mock server

Status: accepted 2026-12-14 (work item 0001).

## Context

The web UI, CLI and MCP server all call the Nebula API (design.md §5.1), but the Go
API does not exist when UI work starts. Without a contract, each client would guess
at shapes and drift.

## Decision

`api/openapi.yaml` (OpenAPI 3.0.3) is the source of truth for the API. Clients
generate their types from it. Until the Go API exists, a mock server in `api/mock/`
implements it, with state, streaming and switchable scenarios. A contract test
validates responses against the spec, first for the mock and later for the Go API.

## Consequences

- UI work runs in parallel with the backend; switching to the Go API is a base URL
  change.
- The Go server can generate its handler interfaces from the same file.
- Every API change starts as a reviewed diff to `openapi.yaml`.
- The mock is code to maintain; it stays small and is deleted for any endpoint the
  Go API serves in all environments.
- 3.0.3 rather than 3.1 so Go generators work today; revisit later.
