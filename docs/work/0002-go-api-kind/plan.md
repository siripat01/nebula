---
id: 0002
status: accepted            # draft | accepted | rejected | built | shipped
spec: ./spec.md
accepted_by: Siripat
accepted_on: 2026-12-14
pr:
---

# Plan: Go API and deployment controller on a local kind cluster

A guided build. The user writes all the code. For each lesson, Claude:

1. explains the goal and the concepts;
2. points to what to read;
3. shows the shape: files, types and signatures, no bodies;
4. for core lessons, writes the failing tests first, on the branch, in their own
   commit;
5. reviews the user's diff against `REVIEW.md`.

When the user is stuck, help comes in order: a hint about the concept, then a
pointer to code or docs, then a small snippet. Claude writes production code only
when the user asks.

Work happens on branch `work/0002-go-api-kind`, one or more commits per lesson. A
lesson is done when its check passes and the review has no open findings.

Toolchain: Go 1.27 (installed), Docker, kind, kubectl. Go tools are pinned as
`tool` directives in `go.mod` (`go get -tool …`, run with `go tool …`):
oapi-codegen, controller-gen, setup-envtest, sqlc, goose, ko, staticcheck.
golangci-lint is pinned in the Makefile.

## Files that change

- `go.mod`, `go.sum`, `Makefile`, `.golangci.yml`: new Go module and targets
  `gen`, `lint`, `test`, `kind-up`, `kind-down`, `kind-load`, `run-api`.
- `cmd/nebula-api/`, `cmd/nebula-controller/`, `cmd/fake-llm/`: binaries.
- `pkg/apis/nebula/v1alpha1/`: CRD types and generated deepcopy.
- `internal/api/`: `oapi.gen.go` (generated), `server.go`, handlers per resource,
  `problem.go`, `middleware.go`, `cursor.go`.
- `internal/api/chat/`: OpenAI stream reader, SSE writer, the chat response type.
- `internal/placement/`: placement and its table tests.
- `internal/controller/`: `modeldeployment_controller.go`, `render.go`,
  `cluster_controller.go`, `profiles.go`, envtest suite.
- `internal/store/`: `queries/*.sql`, `sqlc.yaml`, generated code,
  `requestlog.go`, `sweeper.go`, tests with a Postgres container.
- `db/migrations/`: goose migrations.
- `config/crd/`, `config/rbac/`: generated.
- `deploy/kind/`: `cluster.yaml`, kustomization, Postgres StatefulSet, API and
  controller Deployments, NetworkPolicy, seed data, token script.
- `api/openapi.yaml`: `Cloud` gains `local`; `createDeployment` gains the
  `Idempotency-Key` header.
- `api/mock/`: implements both contract changes; `test/contract.test.ts` gains
  cases for them.
- `web/src/lib/registries.ts`: a `local` cloud entry. `web/vite.config.ts`: the
  proxy adds `Authorization` from `NEBULA_API_TOKEN`.
- `.gitignore`: `bin/`, `.nebula/` (local token).
- `.github/workflows/ci.yml`: Go, web and generated-code checks on pull requests
  and `main`. `biome.json`: skip Kubernetes YAML (`config/`, `deploy/`).
- `CLAUDE.md`, `README.md`: Go commands and "Run on kind".
- `docs/work/0002-go-api-kind/plan.md`, `docs/work/README.md`: status.

## Order of work

Each lesson lists **Learn** (concepts), **Read** (sources), **Build** (what you
write), **Tests** (who writes them) and **Check** (what proves it done). Spec
requirement numbers are in brackets.

### Lesson 1: Go module and Makefile

- **Learn:** modules and packages, `cmd/` vs `internal/` vs `pkg/`, `go tool`
  directives, why tools are pinned.
- **Read:** Go docs "Tutorial: Create a Go module", "Managing dependencies"
  (the tool directives section).
- **Build:** `go mod init github.com/siripat01/nebula`; `cmd/nebula-api/main.go`
  that prints the version; the Makefile with `build`, `lint`, `test`; pin the
  tools; `.golangci.yml`; ignore `bin/`.
- **Tests:** none yet.
- **Check:** `make build lint test` succeeds on a clean clone.

### Lesson 2: The API server from the contract

- **Learn:** contract-first code generation, oapi-codegen's strict server,
  `http.ServeMux`, graceful shutdown with `signal.NotifyContext`, `slog`.
- **Read:** oapi-codegen README (strict server, `std-http-server`); ADR 0001 and
  ADR 0015.
- **Build:** `internal/api/oapi-codegen.yaml` and `make gen`; `server.go` with a
  type that embeds an "unimplemented" stub and answers `501` problems;
  `/healthz` and `/readyz`; `problem.go`; `main.go` with flags, logging and
  shutdown.
- **Tests:** the user writes their first test, `healthz` returning 200, using
  `httptest`. Claude reviews its style.
- **Check:** `go run ./cmd/nebula-api` then `curl localhost:8080/healthz` gives
  200, and `curl …/api/v1/projects` gives a `501` with
  `application/problem+json`.

### Lesson 3: Custom resource types

- **Learn:** the parts of a Kubernetes object (`TypeMeta`, `ObjectMeta`, spec,
  status), the status subresource, kubebuilder markers, generated deepcopy,
  printer columns, `metav1.Condition`.
- **Read:** the Kubebuilder book chapter "Designing an API"; the API conventions
  doc, spec and status section.
- **Build:** `pkg/apis/nebula/v1alpha1/` with `ModelDeployment` and `Cluster`
  from spec.md, using validation markers that match the contract (name pattern,
  enums, minimums); `make gen` runs controller-gen.
- **Tests:** Claude writes `config/crd/crd_test.go`. It loads the generated CRDs
  into envtest and expects a bad spec (`replicas.max: 0`, `tier: bogus`) to be
  rejected and a good one accepted.
- **Check:** `go test ./config/...` passes; `kubectl explain modeldeployment.spec`
  works on kind after lesson 4.

### Lesson 4: kind, images and least privilege

- **Learn:** kind node images and `extraPortMappings`, ko and `kind.local`,
  kustomize bases, ServiceAccount, Role vs ClusterRole, NodePort, StatefulSet and
  PVC, NetworkPolicy (kind's default CNI enforces none, so install one).
- **Read:** the ko docs "Deployment" page (kind section); Kubernetes docs "Using
  RBAC Authorization"; the kind config docs.
- **Build:** `deploy/kind/` (cluster config, Postgres StatefulSet, API and
  controller Deployments with their own ServiceAccounts, RBAC from
  controller-gen markers, the namespaces and seed `Cluster`); the token script
  that writes the Secret and `.nebula/token`; `make kind-up` (create cluster,
  install the CNI, ko build, apply, wait) and `make kind-down`.
- **Tests:** Claude writes `deploy/kind/rbac_check.sh`, a `kubectl auth can-i`
  matrix for both ServiceAccounts.
- **Check:** [1] `make kind-up` twice succeeds; `curl localhost:8080/healthz`
  gives 200; the RBAC script passes; `make kind-down` leaves no cluster.

### Lesson 5: Reading from the cache, and pagination

- **Learn:** controller-runtime's manager, cache and client; informers and why
  reads come from them; the namespace = project mapping; keyset pagination with
  opaque cursors.
- **Read:** controller-runtime `pkg/client` and `pkg/cache` package docs; spec.md
  "API server".
- **Build:** wire a manager (cache only, no controllers) into the API; handlers
  `listProjects`, `listClusters`, `listDeployments`, `getDeployment`,
  `listWorkloads` (phase filter, `sort=-usdPerHour`); `cursor.go`.
- **Tests:** Claude writes handler tests on a fake client: page boundaries with
  inserts between pages, a bad cursor → 400, an unknown project → 404, a
  namespace without the project label (for example `kube-system`) → 404, and the
  workloads filter and sort. [12, tenancy]
- **Check:** tests pass; on kind, the contract test's list and get cases pass.

### Lesson 6: The deployment controller

- **Learn:** level-triggered reconcile, the workqueue, owner references and
  garbage collection, server-side apply and field owners, `Owns()` watches,
  `observedGeneration`, conditions, conflicts and requeues.
- **Read:** the Kubebuilder book "Implementing a controller"; spec.md
  "Deployment controller" and "Runtime profiles".
- **Build:** `render.go` (pure: spec + profile → Deployment and Service),
  `modeldeployment_controller.go`, `profiles.go` with the `fake` profile,
  `cluster_controller.go` heartbeat, `cmd/nebula-controller`.
- **Tests:** Claude writes `render_test.go` (table) and an envtest suite:
  Pending → Ready as the test sets the owned Deployment's status; `Failed` on a
  progress deadline; a spec edit rolls through; a deleted owned Deployment is
  recreated; a second reconcile with no change makes no write; `lastSeen`
  advances. [6, 7, 11]
- **Check:** tests pass; on kind, `kubectl get modeldeployments -A` shows the
  seeded ones `Ready` (they use `fake-llm` from lesson 10a, so do 10a first or
  use a placeholder echo image until then).

### Lesson 7: Placement and create

- **Learn:** validating at the boundary, pure functions for decisions, mapping
  Kubernetes errors (`AlreadyExists` → 409), read-your-writes through
  `APIReader`.
- **Read:** spec.md "API server" (create path, placement); ADR 0016 for what
  lesson 9 will add.
- **Build:** `internal/placement` (`Place(spec, clusters) (Placement, error)`);
  `createDeployment` with `dryRun`; the `getDeployment` fallback to `APIReader`.
  Contract change 1: add `local` to `Cloud` in `openapi.yaml`, the mock and the
  web registry.
- **Tests:** Claude writes placement table tests (cheapest wins, queue breaks
  ties, no cluster offers the pool → 400 with a reason), create tests (201 body,
  duplicate → 409, dry run creates nothing) and a read-your-writes test with an
  empty cache. [3, 5]
- **Check:** tests pass; `pnpm test` still passes; on kind, create from the
  console and watch the new deployment reach `Ready`.

### Lesson 7b: CI (moved up from lesson 13)

- **Learn:** what a pull request should prove; why CI and local runs share the
  same `make` and `pnpm` commands.
- **Build:** `.github/workflows/ci.yml` with three jobs: Go, web, generated code.
  Written by Claude at the user's request. CD waits for the cloud clusters.
- **Tests:** none; the workflow runs the existing ones.
- **Check:** all three jobs are green on a pull request.

### Lesson 8: Postgres, migrations and sqlc

- **Learn:** goose migrations embedded with `embed.FS`, init containers, pgx
  pools, sqlc's model (write SQL, get typed Go), testing against a real Postgres
  container.
- **Read:** sqlc "Getting started with PostgreSQL"; the goose README (embedded
  migrations); ADR 0013.
- **Build:** `db/migrations/0001_init.sql` (the three tables from spec.md),
  `sqlc.yaml`, the queries, `nebula-api migrate`, the init container, seed
  `spend_samples`, and a store test helper that starts Postgres in Docker.
- **Tests:** the user writes one round-trip test for `spend_samples`; Claude
  reviews it.
- **Check:** `make test` runs the store tests; on kind, `psql` shows the tables
  and the seed rows.

### Lesson 9: The request log (audit and idempotency)

- **Learn:** why two stores cannot share a transaction, the order of operations
  in ADR 0016, unique constraints as the idempotency lock, body hashing, the
  sweeper as a reconcile loop for rows.
- **Read:** ADR 0016; the Stripe API docs on idempotent requests (for the
  behaviour, not the code).
- **Build:** `requestlog.go` (begin, commit, fail, replay); wire it into
  `createDeployment` around the Kubernetes create; the label
  `nebula.dev/request-id`; `sweeper.go`, started by the API's manager. Contract
  change 2: the `Idempotency-Key` header in `openapi.yaml` and the mock.
- **Tests:** Claude writes tests for: one audit row per create, and per rejected
  create; replay with the same key and body returns the same body and makes no
  second resource; the same key with a new body → 409; Postgres down → 503 and no
  resource; a crash after the create (simulated) is settled as `committed` by the
  sweeper; a crash before it is settled as `failed`. [4, 9]
- **Check:** tests pass; on kind, two identical `curl` creates with one key make
  one resource and return identical bodies.

### Lesson 10a: The fake model server

- **Learn:** the shape of the OpenAI chat completions stream (`data:` chunks,
  `[DONE]`, `usage`), `http.Flusher`, deterministic output for tests.
- **Read:** the OpenAI API reference for streaming chat completions.
- **Build:** `cmd/fake-llm` with flags for TTFT, tokens per second and reply
  text; its image; the `fake` profile points at it.
- **Tests:** the user writes one test that reads the stream back.
- **Check:** `curl -N` against it streams chunks at the set rate.

### Lesson 10b: The chat proxy

- **Learn:** SSE framing, request contexts and cancellation, measuring TTFT
  honestly, writing after the response with a detached context
  (`context.WithoutCancel`), the strict server's custom response types.
- **Read:** spec.md "Chat proxy"; the `net/http` docs for `Flusher` and
  `ResponseController`.
- **Build:** `internal/api/chat/` (upstream reader, SSE writer, the response type
  whose `Visit` method streams), the `chat_requests` insert, `503` when the
  deployment is not `Ready`.
- **Tests:** Claude writes tests with `fake-llm` in process: frames validate
  against the contract; TTFT is at least fake-llm's set TTFT; a client abort
  closes the upstream connection within 1 s; an upstream failure mid-stream ends
  without `done`; one `chat_requests` row per chat. [8, 10]
- **Check:** tests pass; on kind, the console Playground streams and Stop works.

### Lesson 11: Metrics, spend and auth

- **Learn:** `date_bin` and `percentile_cont` in Postgres, building series with
  empty buckets, money rounding, bearer middleware with
  `crypto/subtle.ConstantTimeCompare`.
- **Read:** the Postgres docs for aggregate functions and `date_bin`; spec.md
  "Cost".
- **Build:** `getDeploymentMetrics`, the deployment's `metrics` and `usdPerHour`,
  `getSpendSummary`, the auth middleware, the Vite proxy header.
- **Tests:** Claude writes tests: series from seeded rows match hand-computed
  values (empty buckets included); spend and forecast match; no token or a wrong
  token → 401 problem; `/healthz` is open. [10, 12, 13]
- **Check:** tests pass; the console's Overview and Metrics tab show Go API data.

### Lesson 12: The real CPU model (spike, one hour)

- **Learn:** what changes from a fake to a real model: weights, memory, readiness
  time, arm64 images.
- **Build:** try vLLM's CPU image on arm64 with a 0.5B instruct model; if it does
  not run within the hour, use llama.cpp's server. Add the `cpu` profile and
  `make kind-up PROFILE=cpu`. Record the choice and why in this plan.
- **Tests:** none; this is a spike.
- **Check:** the Playground streams a real model's answer on kind.

### Lesson 13: Prove it and ship

- **Learn:** the factory's verify and review stages.
- **Build:** the contract test against kind; the verify skill pointed at the Go
  API; NetworkPolicy check; README "Run on kind"; CLAUDE.md
  commands; demo recording.
- **Tests:** everything in Proof.
- **Check:** every row of Proof passes; then `/deslop`, `pstack:no-comments`,
  `pstack:thermos` and the PR.

## Risks

- **Learning curve:** some lessons (6, 9, 10b) are hard on first contact. Each
  stays small enough to finish in one or two sittings; if one runs over, split it
  instead of skipping its tests.
- **envtest binaries on arm64:** setup-envtest publishes arm64 builds; if a
  version is missing, pin the nearest one that exists.
- **NetworkPolicy on kind:** kindnet does not enforce policies. Lesson 4 installs
  Calico (or kind's built-in policy support if this kind version has it); the
  check in lesson 13 proves enforcement.
- **arm64 model images:** handled by the lesson 12 spike; everything else uses
  `fake-llm`.
- **Contract drift:** both contract changes go through `openapi.yaml` first, and
  the mock and Go API must both pass the new cases.
- **Memory:** kind with Postgres, the API, the controller and two fake models
  fits in about 2 GB; the `cpu` profile adds about 2 GB with one replica.

## Proof

| Requirement | Surface | Passes when |
|---|---|---|
| 1 | kind | `make kind-up` run twice succeeds; `make kind-down` leaves no `nebula` cluster |
| 2 | contract test against kind | `NEBULA_CONTRACT_BASE_URL=http://localhost:8080 pnpm --filter @nebula/mock test` passes in `healthy` |
| 3, 4, 9 | Go tests (Postgres container, fake client) | lesson 7 and 9 tests pass |
| 5 | Go test | create then get with an empty cache returns 200 |
| 6, 7, 11 | envtest | lesson 6 suite passes |
| 8 | Go tests and verify skill on kind | lesson 10b tests pass; the Playground streams and Stop cancels |
| 10, 12 | Go tests | lesson 11 numbers match |
| 13 | Go test, kind | no token → 401; `curl` with `.nebula/token` → 200 |
| Security | kind | RBAC script passes; a pod in another namespace times out reaching a model Service; the API pod reaches it |
| Non-functional latency | Go benchmark | list handlers at 100 deployments under 50 ms p95; checked with `pstack:benchmark-checklist` |
| Demo | verify skill + recording | create in the console, Pending → Ready, chat, audit rows in `psql` |
