---
id: 0002
title: Go API and deployment controller on a local kind cluster
status: accepted         # draft | accepted | rejected
source: idea             # idea | bug | incident
milestone: M1
created: 2026-12-14
accepted_by: Siripat
accepted_on: 2026-12-14
---

# Go API and deployment controller on a local kind cluster

## Problem

The web console (0001) runs against a mock. Nothing in Nebula yet stores intent in
Kubernetes, reconciles it, records an audit trail, or serves a real model. Until
the Go API exists, the UI, the future CLI and the MCP server have nothing real to
call, and every later milestone (cloud clusters, inference on GPUs, training)
depends on this core.

## Proposed outcome

- A Go API server that implements `api/openapi.yaml` and passes the existing
  contract test (`NEBULA_CONTRACT_BASE_URL`) unchanged.
- `ModelDeployment` and `Cluster` custom resources, and a deployment controller
  that reconciles a `ModelDeployment` into a running CPU model server and reports
  its status.
- Postgres holding the audit log, idempotency keys and seeded spend data.
- Chat in the playground streams from a real (CPU) model server through the API.
- Everything runs on a local `kind` cluster with one command; no cloud account.
- Observable in a demo: `make kind-up`, point the console at the Go API, create a
  deployment in the UI, watch it go Pending → Ready, chat with it, and see the
  audit rows in Postgres.

## Affected users and systems

- Users (design doc §3): ML engineer (create and chat), platform admin (audit),
  AI agent later through MCP (idempotent writes).
- Components (design doc §5.2): API server, Deployment controller, Postgres.
  The web UI is unchanged.

## Constraints

- Guided build (amended 2026-12-14, replacing the earlier pairing split): the
  user writes all the code, scaffolding included, to learn every layer. Claude
  teaches each step (concepts, what to read, the shape of the solution), writes
  the failing tests that define done for the core steps, answers questions with
  hints before code, and reviews every diff. Claude writes code only when the
  user asks for it.
- No cloud resources and no cost. GPU serving is 0004; cloud clusters are 0003.
- No long-lived credentials: the API and controller use their own ServiceAccounts
  with least-privilege RBAC. Auth is a development token until OIDC lands.
- Design doc §5.1 holds: one API for all clients; CRDs hold intent, Postgres holds
  audit, cost and history (ADR 013).

## Open questions

- Server codegen: `oapi-codegen` strict server, or another generator? How does the
  hand-written SSE chat handler sit beside generated handlers?
- Audit and CRD writes cannot share a transaction: outbox pattern, or another
  approach?
- Read-your-writes with the informer cache: when does a read go to the API server?
- Contract cursor pagination and sort-by-cost over Kubernetes lists.
- Postgres on kind: plain StatefulSet or CloudNativePG? Migrations tool.
- CPU model server: vLLM CPU build or a small streaming stub, or both (stub for
  tests, vLLM for demos)?
- Image build and dev loop: `ko`, Tilt, or plain `make`?
- Which endpoints are real in 0002 and which stay seeded (spend, metrics, clusters
  heartbeat)?
