# Notes: Go API and kind, Lessons 1–4

A study guide for work item 0002, written so it still makes sense weeks later.
Each lesson has: what was built, how it works, why, the mistakes we hit, and
questions to test yourself. Answers to the questions are in the text above them.

## The big picture

```
api/openapi.yaml ──oapi-codegen──▶ internal/api        (HTTP API, Lesson 2)
pkg/apis/…/*_types.go ──controller-gen──▶ CRDs + deepcopy (Lesson 3)
internal/*/rbac.go ──controller-gen──▶ config/rbac       (Lesson 4)
deploy/kind/ + config/ ──make kind-up──▶ local cluster   (Lesson 4)
```

One idea repeats in every lesson: **write the source of truth once, generate
the rest.** The contract generates the HTTP server. The Go types generate the
CRDs. The RBAC markers generate the roles. You edit the source, run `make gen`,
and never hand-edit generated files.

The second idea: **every step ends with a check you can run.** `make lint`,
`make test`, `rbac_check.sh`, `make kind-up` twice. If the check is green, the
step is done.

---

## Lesson 1: Go module and Makefile

**Built:** `go.mod`, `Makefile` (`build`, `test`, `lint`, `tidy`, `gen`).
Commit `8f6ec19`.

**How tools are pinned.** Go 1.24+ has a `tool` block in `go.mod`:

```
tool (
    github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen
    sigs.k8s.io/controller-tools/cmd/controller-gen
    ...
)
```

You add one with `go get -tool <path>@<version>` and run it with
`go tool <name>`. The version is locked in `go.mod`/`go.sum`, so everyone (and
CI) runs the same version. No `brew install`, no "works on my machine".

**Makefile basics.**
- Recipe lines start with a **tab**, never spaces (`missing separator` error).
- `@` at the start hides the command itself and shows only its output.
- `$$` in a recipe passes a literal `$` to the shell: `$$(go tool setup-envtest use -p path)`.
- `.PHONY` lists targets that are commands, not files.

**Ask yourself**
- Why `go tool controller-gen` instead of installing controller-gen globally?
- What breaks if a recipe line is indented with spaces?

---

## Lesson 2: The API server from the contract

**Built:** `internal/api/` (generated server, handlers, problem errors),
`cmd/nebula-api/main.go`. Commits `db78f09`, `4b67d52`.

**The flow of a request**

```
HTTP request
  → net/http ServeMux           /healthz, /readyz handled directly (ok())
  → generated router            parses path and query params from openapi.yaml
  → strict handler              decodes JSON body into a typed RequestObject
  → your method (Server.X)      returns a typed ResponseObject or an error
  → error? → responseError      turns it into RFC 9457 problem+json
```

**Code generation.** `internal/api/gen.go` has
`//go:generate go tool oapi-codegen -config oapi-codegen.yaml ../../api/openapi.yaml`.
`make gen` runs every `go:generate` line. The config asks for `models`,
`std-http-server` and `strict-server`. "Strict" means each endpoint is a Go
method with typed input and output, so the compiler catches a handler that
returns the wrong shape.

`var _ StrictServerInterface = (*Server)(nil)` is a compile-time check: if
`Server` is missing a method the contract needs, the build fails.

**Errors as problem+json (RFC 9457).** Every error response has
`Content-Type: application/problem+json` and the body
`{type, title, status, detail}`. `problem.go` has three pieces:
- `writeProblem`: writes any problem.
- `requestError`: a bad request (bad JSON, `?limit=abc`) → 400.
- `responseError`: a handler error. `errors.Is(err, errNotImplemented)` → 501.
  Anything else → 500 with a **generic** detail, and the real error goes to the
  log only. Internal errors never leak to the client.

**The bug we found.** `HandlerFromMux` answered a bad query parameter with
plain text, not problem+json. The fix is `HandlerWithOptions(..., ErrorHandlerFunc: requestError)`.
The test `bad_query_parameter` fails if you undo it.

**main.go patterns**
- `slog.SetDefault(log)`: without it, libraries log in a different format
  (we saw text and JSON mixed).
- slog takes key/value pairs: `log.Info("starting", "addr", addr)`. An odd
  number of arguments prints `!BADKEY` / "missing a final value".
- `signal.NotifyContext` + `srv.Shutdown(ctx)`: on Ctrl+C or SIGTERM
  (Kubernetes stopping a pod), finish in-flight requests, then exit.
- `ReadHeaderTimeout`: a slow client can't hold a connection open forever.

**Testing HTTP without a server.** `httptest.NewRequest` + `httptest.NewRecorder`
call the handler in memory. No port, no race with startup, and coverage counts.
(Our first tests called a server on :8081, so coverage was 0%.)

**Mistakes we hit**
- Tests hitting a real port → 0% coverage. Use `httptest`.
- `go run` then `curl` immediately → curl ran before the server compiled.
- A test that passes even when the code is broken proves nothing: break the
  code on purpose once and watch the test fail. Use `go test -count=1`, because
  Go caches test results and may not rerun.

**Ask yourself**
- Why return 500 with a generic message instead of `err.Error()`?
- What does the strict server give you that a plain `http.HandlerFunc` doesn't?
- Why does `main` need `signal.NotifyContext` when running on Kubernetes?

---

## Lesson 3: Custom resource types (CRDs)

**Built:** `pkg/apis/nebula/v1alpha1/` (`groupversion_info.go`,
`modeldeployment_types.go`, `cluster_types.go`, generated
`zz_generated.deepcopy.go`), `config/crd/bases/*.yaml`, the envtest test
`config/crd/crd_test.go`. Commit `9a0e4c3`.

**The libraries**

| Library | Role | You use |
|---|---|---|
| `k8s.io/apimachinery` | the grammar of every object | `TypeMeta`, `ObjectMeta`, `Condition`, `runtime.Scheme` |
| `k8s.io/api` | built-in types | `corev1.Namespace`, `appsv1.Deployment` |
| `k8s.io/client-go` | the connection | `rest.Config` |
| `controller-runtime` | the framework | client, manager, reconciler, envtest |
| `controller-gen` (tool) | generator | deepcopy, CRD YAML, RBAC |
| `setup-envtest` (tool) | downloads a real kube-apiserver + etcd for tests | |

**The five parts of every kind**

```go
// +kubebuilder:object:root=true          ← generate DeepCopyObject + a CRD
// +kubebuilder:subresource:status        ← status gets its own endpoint
type ModelDeployment struct {
    metav1.TypeMeta   `json:",inline"`               ← apiVersion, kind
    metav1.ObjectMeta `json:"metadata,omitempty"`    ← name, namespace, labels
    Spec   ModelDeploymentSpec   `json:"spec"`       ← what the user wants
    Status ModelDeploymentStatus `json:"status,omitempty"` ← what is true now
}
// plus a ModelDeploymentList, and registration in addKnownTypes
```

Spec is written by the user (through the API). Status is written by the
controller. They never write each other's half.

**Package markers** (above `package v1alpha1`):
`+kubebuilder:object:generate=true` and `+groupName=nebula.dev`.

**Registering types.** `runtime.NewSchemeBuilder(addKnownTypes)`, and
`addKnownTypes` calls `s.AddKnownTypes(GroupVersion, &ModelDeployment{}, …)`.
The scheme maps a Go type to its API kind, so a client knows which URL to call.
(We use apimachinery's builder, not controller-runtime's `scheme.Builder`:
that one is deprecated, because API packages should depend only on apimachinery.)

**Validation markers**

| Marker | Example | Rejects |
|---|---|---|
| `Enum=a;b` (semicolons) | `Enum=interactive;batch` | `tier: bogus` |
| `Minimum=N` | `Minimum=1` on `max` | `max: 0` |
| `MinLength=N` | `MinLength=1` on `model` | `model: ""` |
| `XValidation:rule="…",message="…"` | on the `ReplicaRange` type | `min: 3, max: 2` |
| `+optional` + `omitempty` | status fields | nothing; makes it optional |

A field **without** `omitempty` is **required**. That's how "missing pool" is
rejected with no marker.

**CEL and `self`.** `self` is the value the marker sits on. On the `Min` field,
`self` is just a number and can't see `max`. On the `ReplicaRange` type, `self`
is `{min, max}`, so `self.max >= self.min` works. Rules use **JSON names**
(`self.max`), not Go names.

**`omitempty` in detail**
- Go's JSON encoder leaves the field out when it's the zero value (`0`, `""`, `nil`).
- controller-gen makes the field optional in the CRD.
- **The trap:** `replicas.min: 0` is meaningful (batch scales to zero).
  With `omitempty`, Go would drop the 0, the field would look missing, and the
  API server would reject it. So `min` has no `omitempty`.
- If a field is optional *and* zero is meaningful, use a pointer (`*int32`):
  `nil` = not set, `&0` = zero. That's why `ClusterStatus.GPUs` is `*GPUCount`.
- `omitempty` never drops a non-pointer struct (`"status": {}` still appears).
  Go 1.24's `omitzero` does.

**The status subresource.** With `+kubebuilder:subresource:status`, a normal
update ignores changes to `status`, and status changes go through
`/status`. That's what lets RBAC give status to the controller only.
`TestStatusIsASubresource` proves it.

**Generated code.** `DeepCopyObject()` is required for a type to be a
`runtime.Object`. Before the first `make gen`, the editor shows "missing method
DeepCopyObject": that's expected. **Never take the editor's "implement
interface" quick fix**: it writes `panic("unimplemented")` stubs that clash
with the generated methods. Run `make gen` instead.

**envtest.** `crd_test.go` starts a real kube-apiserver and etcd (no cluster,
no Docker), loads the generated CRDs, and checks good specs are accepted and
bad ones rejected with `apierrors.IsInvalid`. It uses `unstructured` objects,
so the test doesn't depend on the Go types it's testing.

**Mistakes we hit**
- `-w` on the controller-gen line printed the marker help and generated nothing.
- Types in `internal/api/v1` while the Makefile read `./pkg/...`.
- `json:"replicas{min,max}"`: a tag is one name; nested JSON needs its own struct.
- Typo `json:"rumtime"`: every valid request would fail.
- `MinLength` on a list (`pools`) → controller-gen error; it only applies to strings.
- Kind named `ClusterType` → the API server only knew `clustertypes`, so
  `kind: Cluster` had "no matches".
- `[no test files]` in `go test` output is not a failure; `FAIL` is.

**Ask yourself**
- Why does the CEL rule go on the type, not on a field?
- Why does `replicas.min` have no `omitempty`?
- Why is status a subresource?
- Why must you never accept the `DeepCopyObject` quick fix?

---

## Lesson 4: kind, images and least privilege (steps 1–3 of 7)

**Built so far:** `deploy/kind/` (`cluster.yaml`, `namespaces.yaml`,
`seed-cluster.yaml`, `serviceaccounts.yaml`, `rbac-bindings.yaml`,
`kustomization.yaml`, `rbac_check.sh`), `config/crd/kustomization.yaml`,
`config/rbac/` (generated roles + kustomization), `internal/api/rbac.go`,
`internal/controller/rbac.go`, Makefile `kind-up`/`kind-down`.
Commits `a65d1b1`, `cedf0c7`, `4c09ef2`.

### Step 1: the kind cluster

kind runs a whole Kubernetes node as one Docker container
(`nebula-control-plane`, Kubernetes 1.37).

```
your laptop 127.0.0.1:19080 ──extraPortMappings──▶ node container :30080 ──NodePort──▶ API pod (step 4)
```

- `listenAddress: "127.0.0.1"`: only this machine can reach it, not the network.
- We use 19080, not 8080, because your own `go run` uses 8080 and other
  containers hold 28080/30080.
- `kind-up` is **idempotent**: `kind get clusters | grep -qx nebula || kind create …`.
  `-x` = exact line match; `||` = run the right side only if the left fails.
- Always pass `--name nebula` / `--context kind-nebula`, so the other cluster
  (`mlss`) is never touched.

### Step 2: namespaces, CRDs, seed data

- **Project = namespace** with label `nebula.dev/project=<name>`. `nebula-system`
  has no label, so the API can tell system namespaces from projects.
- **Order matters:** apply CRDs → `kubectl wait --for=condition=Established` →
  then apply objects of those kinds. Otherwise: `no matches for kind "Cluster"`.
- **How a CRD becomes an API:** apply the CRD → the API server's apiextensions
  component checks the schema → creates REST endpoints like
  `/apis/nebula.dev/v1alpha1/clusters` → marks `Established`. Objects are
  stored in etcd. Validation runs on every create/update, in the real cluster.
- **Kustomize rules**
  - Paths in a `kustomization.yaml` are relative to **that file's folder**.
  - It refuses single **files** outside its folder (security), but accepts a
    **folder that has its own kustomization.yaml**. Hence
    `config/crd/kustomization.yaml` and `- ../../config/crd`.
  - `kubectl kustomize dir/` shows what `apply -k` would send, without a cluster.
- Go doc comments on fields become `kubectl explain` descriptions.

**Mistakes we hit:** file paths outside the kustomize root; the
`kustomization.yaml` placed inside `bases/` (paths became `bases/bases/…`);
`matadata` typo; seed `Cluster` without the required spec.

### Step 3: RBAC (least privilege)

**The pieces**

| Object | Scope | Says |
|---|---|---|
| ServiceAccount | namespace | "I am this pod" (`system:serviceaccount:<ns>:<name>`) |
| Role | one namespace | a list of rights in that namespace |
| ClusterRole | cluster | a list of rights, usable everywhere |
| RoleBinding | one namespace | give a role to someone, **in this namespace only** |
| ClusterRoleBinding | cluster | give a ClusterRole to someone, **everywhere** |

**The binding decides the scope.** A ClusterRole bound with a RoleBinding
applies in one namespace only.

**Rule format:** `groups` (API group: `""` = core, `apps`, `nebula.dev`,
`coordination.k8s.io`), `resources` (lowercase plural, from
`kubectl api-resources`), `verbs` (`get list watch create update patch delete`).
Subresources: `modeldeployments/status`. "Read" = `get;list;watch`
(the cache in Lesson 5 needs `watch`).

**The split between the two programs**

```
user ──POST──▶ API ──create──▶ ModelDeployment.spec   ◀──watch── controller
                                                                    │
                                     .status ◀────update────────────┤
                                     Deployment + Service ◀─create──┘
```

| Resource | API | Controller |
|---|---|---|
| namespaces | read | — |
| modeldeployments | read + create | read only |
| modeldeployments/status | — | update |
| clusters | read | read |
| clusters/status | — | update |
| deployments, services | — | full |
| leases (nebula-system only) | — | get, create, update |
| secrets | — | — |

- The API is exposed to the network. If its token is stolen, the attacker can
  create ModelDeployments, but can't run pods, read Secrets or fake `Ready`.
- The controller can't change the spec, so it can never change what a user asked for.

**Why ClusterRoles for the API:** projects (namespaces) are created at runtime,
and a Role only covers namespaces that existed when it was written. Also
`namespaces` and `clusters` are cluster-scoped, so only a ClusterRole can grant them.
The API code narrows it back down by checking the project label (Lesson 5).

**Why a Role for the lease:** leader election (only one controller replica acts
at a time) uses a Lease in one fixed namespace, `nebula-system`. A cluster-wide
right would let a bug or a stolen token take other components' leases, for
example in `kube-system`. `can-i create leases -n kube-system` → `no`.

**Markers → roles.** `+kubebuilder:rbac:groups=…,resources=…,verbs=a;b` in
`internal/api/rbac.go` and `internal/controller/rbac.go`. Each file sits in
the package whose code needs the rights. `make gen` runs controller-gen twice
with `fileName=api_role.yaml` / `controller_role.yaml` (otherwise both write
`role.yaml` and the second overwrites the first). Rules with the same group and
verbs are merged in the output.

**Testing RBAC.** `rbac_check.sh` asks the API server
`kubectl auth can-i <verb> <resource> --as system:serviceaccount:…` for 33
yes/no cases. It refuses to run if the ServiceAccounts don't exist, because a
missing cluster says "no" to everything and would pass every "no" row.

**Mistakes we hit**
- `namespaces` under `groups=nebula.dev` (it's core: `groups=""`).
- Both ClusterRoleBindings named `nebula` → the second replaces the first.
- Role copied from the docs with `pods` / `nebula.dev` instead of `leases` /
  `coordination.k8s.io`.
- An unsaved editor buffer: controller-gen reads the file on disk.
- In the test script, `res/status` in `can-i` means "the object named status";
  subresources need `--subresource=status`.
- `roleRef` can't be changed after creation; delete and re-create the binding.

**Ask yourself**
- Why can't a Role in each project namespace replace the API's ClusterRole?
- Why does the lease get a Role?
- What can an attacker do with the API's token? What can't they?
- Why does `rbac_check.sh` check that the ServiceAccounts exist first?

---

## Still to come in Lesson 4

4. ko builds the API image (`KO_DOCKER_REPO=kind.local`), Deployment + NodePort
   Service on 30080 → `curl 127.0.0.1:19080/healthz` returns `ok`.
5. Postgres StatefulSet + PVC; password in a generated Secret.
6. Token script: random token → Secret + `.nebula/token` (git-ignored).
7. A CNI that enforces NetworkPolicy.

## Commands you'll use often

```bash
make gen && make lint && make test          # after any Go or marker change
make kind-up                                # safe to run any time
make kind-down                              # free the memory
kubectl kustomize deploy/kind | less        # what apply -k would send
K="kubectl --context kind-nebula"
$K api-resources --api-group=nebula.dev
$K explain modeldeployment.spec
$K get clusters,modeldeployments -A
deploy/kind/rbac_check.sh
```
