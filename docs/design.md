# Nebula: design document

| | |
|---|---|
| **Status** | Draft |
| **Last updated** | 2026-12-13 |
| **Purpose** | Portfolio project for AI platform / AI infrastructure engineering roles |

## 1. Summary

Nebula is a control plane that treats GPUs on AWS and GCP as one pool. ML engineers
and AI agents use it to develop in GPU workspaces, fine-tune models, serve them, and
watch cost and performance. It has one API and three clients: a web UI for people, a
CLI for scripts, and an MCP server for AI agents.

The project is judged by five recorded demos, each backed by measured numbers
(section 8), not by its number of features.

## 2. Goals and non-goals

### Goals

- Run GPU workloads on EKS and GKE from one API, choosing the cloud by cost, data
  location and available capacity.
- Offer four kinds of workload: **Workspaces** (Jupyter, VS Code, SSH), **TrainingRuns**
  (fine-tuning), **ModelDeployments** (LLM inference) and self-service infrastructure
  (buckets and databases through Crossplane).
- Survive spot preemption without losing more than a few minutes of training progress.
- Serve LLMs within latency SLOs, scaling on LLM-specific signals.
- Let AI agents operate the platform through MCP, with dry-run, policy, budgets, human
  approval and an audit log.
- Show where every GPU-dollar goes, including idle cost.
- Rebuild everything from scratch with one command and tear it down with another.

### Non-goals

- Multi-node distributed pre-training: too expensive for the credit budget.
- A custom Kubernetes scheduler: Kueue and the default scheduler are used instead.
- Billing, invoicing or payments.
- Hard multi-tenancy between untrusted customers. Isolation tiers are documented
  (section 7.5), but only the namespace tier is built.
- Backstage or a general-purpose developer portal.
- On-premises or third-party GPU clouds. The design leaves room for them (pull-based
  spokes) but they are not built.

## 3. Users

| User | Typical request | What they use |
|---|---|---|
| ML engineer | "Give me a GPU notebook", "Fine-tune this model", "Serve it" | Web UI, CLI |
| Platform admin | "Keep GPUs busy, stay within budget" | Web UI: capacity, cost, quotas |
| AI agent | "Why is my job pending? Fix it." | MCP server |
| Team lead | "What did we spend, and on what?" | Web UI: cost page |

## 4. Concepts and API

Every resource below is a Kubernetes custom resource on the hub cluster. The Nebula
API server is the only supported way to create them; the web UI, CLI and MCP server
all call that API.

### 4.1 Project

A team's boundary: members, GPU quota, budget, allowed GPU pools. Maps to a namespace
on every spoke and to a Kueue `ClusterQueue`/`LocalQueue` pair.

```yaml
kind: Project
metadata: { name: vision-team }
spec:
  members: [alice@example.com, bob@example.com]
  quota: { gpu.l4: 4 }
  budget: { monthlyUSD: 300, approvalAboveUSD: 20 }
  pools: [l4-spot, l4-ondemand]
```

### 4.2 GPUPool

A class of GPU capacity with an ordered list of fallbacks. Pools are what users ask
for; clouds and instance types are hidden behind them.

```yaml
kind: GPUPool
metadata: { name: l4-spot }
spec:
  gpu: nvidia-l4
  sharing: none            # none | time-sliced
  candidates:              # tried in order of placement score, not list order
    - { cluster: gke-asia,  capacity: spot }
    - { cluster: eks-apac,  capacity: spot }
  fallback: l4-ondemand    # used when no candidate has capacity within timeout
  capacityTimeout: 5m
```

### 4.3 Workspace

An interactive GPU environment. Notebooks and DevBoxes are the same resource with a
different interface.

```yaml
kind: Workspace
metadata: { name: alice-scratch, namespace: vision-team }
spec:
  interface: jupyter       # jupyter | vscode | ssh
  pool: l4-shared          # time-sliced L4
  image: ghcr.io/nebula/pytorch-cuda:2.x
  storage: 50Gi
  idleTimeout: 30m
status:
  phase: Running           # Pending | Running | Stopping | Stopped | Failed
  url: https://ws.nebula.dev/vision-team/alice-scratch
  cluster: gke-asia
  zone: asia-southeast1-b  # pinned: the disk lives here
  costSoFarUSD: 0.42
```

### 4.4 TrainingRun

A fine-tuning job that can be preempted and resumed.

```yaml
kind: TrainingRun
metadata: { name: qwen-support-lora, namespace: vision-team }
spec:
  baseModel: models/qwen3-8b
  dataset: s3://nebula-data/support-tickets/v3
  method: qlora
  pool: l4-spot
  resources: { gpus: 1 }
  estimatedHours: 3
  checkpoint:
    interval: auto         # computed from preemption rate (section 7.2)
    destination: auto      # bucket in the cloud the run lands on
  output: models/qwen3-8b-support
status:
  phase: Running
  attempts:
    - { cluster: eks-apac, start: "10:02", end: "10:47", reason: SpotPreempted }
    - { cluster: gke-asia, start: "10:49", resumedFromStep: 1800 }
```

### 4.5 ModelDeployment

An inference endpoint backed by vLLM.

```yaml
kind: ModelDeployment
metadata: { name: support-bot, namespace: vision-team }
spec:
  model: models/qwen3-8b-support
  runtime: vllm
  tier: interactive        # interactive: min 1 warm replica; batch: scale to zero
  pool: l4-ondemand
  replicas: { min: 1, max: 4 }
  slo: { ttftP95Ms: 800 }
  rollout: { strategy: canary, steps: [10, 50, 100] }
```

### 4.6 Infrastructure claims

Buckets and Postgres databases through Crossplane compositions, kept small on purpose.

```yaml
kind: BucketClaim     # composes to S3 or GCS depending on project placement
kind: PostgresClaim   # composes to RDS or Cloud SQL
```

### 4.7 Approval

Created when an action exceeds a project's `approvalAboveUSD` or a policy demands it.
Approved or denied in the web UI. The original request runs only after approval.

## 5. Architecture

```
            Web UI (TanStack)     CLI (Go)       MCP server (Go)
                    \               |               /
                     └──────────────┼──────────────┘
                                    ▼
┌──────────────────────────── NEBULA HUB (GKE) ─────────────────────────────┐
│ API server (Go): OIDC authn, project RBAC, OpenAPI                        │
│ Policy (OPA) · Budget check · Approval service · Audit log                │
│ CRDs: Project, GPUPool, Workspace, TrainingRun, ModelDeployment, Approval │
│ Controllers: placement, workspace, training, deployment                   │
│ Kueue + MultiKueue (admission, quotas, fair share, dispatch)              │
│ Cost service (billing exports + OpenCost) · Postgres (audit, cost, meta)  │
│ Metrics store (VictoriaMetrics) · Grafana                                 │
└───────────────────────────────────┬───────────────────────────────────────┘
                     pull-based sync │ (agents in spokes call the hub)
         ┌───────────────────────────┴───────────────────────────┐
┌────────▼─────────── SPOKE: EKS ───┐         ┌────────▼────────── SPOKE: GKE ───┐
│ Karpenter GPU node pools          │         │ Node auto-provisioning / classes │
│ Kueue worker                      │         │ Kueue worker                     │
│ Trainer v2 / JobSet               │         │ Trainer v2 / JobSet              │
│ KServe + vLLM, inference gateway  │         │ KServe + vLLM, inference gateway │
│ Workspaces + oauth2-proxy         │         │ Workspaces + oauth2-proxy        │
│ DCGM exporter, Prometheus agent   │         │ DCGM exporter, Prometheus agent  │
│ Crossplane (AWS provider)         │         │ Crossplane (GCP provider)        │
│ S3 + local NVMe weight cache      │         │ GCS + local NVMe weight cache    │
└───────────────────────────────────┘         └──────────────────────────────────┘
```

### 5.1 Principles

1. **The hub stores intent; spokes run it.** If the hub is down, running workspaces,
   training and inference continue. Only new scheduling, the UI and MCP stop.
2. **One API, three clients.** The web UI, CLI and MCP server have no private back
   doors. Policy and audit are enforced once, in the API server.
3. **Build on the ecosystem, own the glue.** Kueue, KServe, vLLM, Karpenter and
   Crossplane do the heavy lifting. Nebula's own code is placement, workspace
   lifecycle, checkpoint/resume orchestration, cost attribution and the agent
   guardrails.
4. **No long-lived credentials.** Workload identity inside each cloud, OIDC federation
   across clouds, short-lived certificates for SSH.
5. **Everything is reproducible.** `make up` builds both clouds from nothing;
   `make down` deletes everything that costs money.

### 5.2 Components

| Component | Owned or reused | Responsibility |
|---|---|---|
| API server | Owned (Go) | AuthN/AuthZ, validation, dry-run, creates CRDs |
| Placement controller | Owned (Go) | Scores candidate clusters; picks where a workload runs |
| Workspace controller | Owned (Go) | Workspace lifecycle, idle detection, auto-stop |
| Training controller | Owned (Go) | Wraps Trainer v2 jobs; preemption handling and resume |
| Deployment controller | Owned (Go) | Renders KServe resources, weight cache, rollout |
| Cost service | Owned (Go) + OpenCost | Allocates cloud bills to projects and workloads |
| MCP server | Owned (Go) | Agent tools on top of the API |
| Web UI | Owned (Vite + TanStack SPA) | Client of the API |
| Kueue / MultiKueue | Reused | Admission, quotas, fair share, multi-cluster dispatch |
| Trainer v2 / JobSet | Reused | Running training pods |
| KServe, vLLM, inference gateway | Reused | Serving, routing, autoscaling hooks |
| Karpenter, GKE auto-provisioning | Reused | GPU node provisioning |
| Crossplane | Reused | Buckets and databases |
| Argo CD | Reused | GitOps for platform components on hub and spokes |
| OpenTofu | Reused | Bootstrap: VPCs, clusters, IAM, before Crossplane exists |

### 5.3 State

- **Kubernetes CRDs** hold workload intent and status. They are the source of truth
  for what should run.
- **Postgres** on the hub holds what does not belong in etcd: audit log, approvals,
  cost history, job history used to learn runtime and preemption rates.
- **Object storage** (S3 and GCS) holds datasets, checkpoints and model weights.
  Model metadata (name, version, base model, eval results, location per cloud) lives
  in Postgres.

## 6. Key flows

### 6.1 Submitting a TrainingRun

1. Client sends `POST /projects/{p}/trainingruns`, optionally with `dryRun=true`.
2. API server authenticates, checks project RBAC, runs OPA policy, estimates cost.
3. Dry run: return estimated cost, candidate placements and whether approval is
   needed. Stop.
4. Cost above `approvalAboveUSD`: create an `Approval`, return `202 Pending approval`.
5. Otherwise, create the `TrainingRun`. The training controller creates a Kueue
   workload.
6. Kueue admits it against the project's quota. The placement controller scores the
   candidate clusters (section 7.1) and MultiKueue dispatches the job to the winner.
7. The spoke's Karpenter or auto-provisioner creates a GPU node. If no capacity
   appears within `capacityTimeout`, the job is withdrawn and the next candidate is
   tried.

### 6.2 Spot preemption during training

1. The cloud sends a preemption notice (AWS: 2 minutes, GCP: about 30 seconds).
2. A node-level handler signals the training pod; it writes a final checkpoint if the
   notice is long enough.
3. The pod dies. The training controller records the attempt and the last completed
   checkpoint step.
4. The run goes back through placement. If it lands on the other cloud, the
   checkpoint is copied there first, and the copy cost is part of the placement score.
5. The new pod restores model, optimizer, scheduler, RNG and dataloader state, then
   continues.

### 6.3 Workspace lifecycle

```
Pending ──▶ Running ──(idle > idleTimeout)──▶ Stopping ──▶ Stopped
   ▲           │                                              │
   │           └──(user stops)──▶ Stopping                    │
   └──────────────────────(user starts)───────────────────────┘
```

- **Stopped** keeps the persistent volume and releases the pod and GPU.
- A restart is pinned to the zone of the volume.
- Idle means all of: no Jupyter kernel activity or open editor connection, no SSH
  session, and GPU utilization under 5%, for `idleTimeout`.

### 6.4 Agent action with approval

1. Agent calls MCP tool `deploy_model` with `dry_run: true` and receives cost and
   placement.
2. Agent calls it again with `dry_run: false` and an idempotency key.
3. The API server applies the same checks as for a person. The cost exceeds the
   threshold, so an `Approval` is created and the tool returns `pending_approval` with
   its id.
4. A person approves in the web UI. The deployment is created.
5. The audit log records the agent, the person it acted for, the tool, its arguments,
   the decision and the result.

## 7. Engineering problems

### 7.1 Placement: data gravity versus GPU price

Moving data between clouds costs about $0.08–0.12 per GB. Copying the weights of a
70B model (~140 GB) costs more than an hour of an L4. Placement therefore scores:

```
score(cluster) = gpu_price × estimated_hours
               + egress_cost(inputs not already in that cloud)
               + expected_wait × wait_penalty
               + preemption_rate × expected_rework_cost
```

`estimated_hours` starts as the user's estimate and is later corrected from history.
Weights are copied once per cloud into a regional cache, not once per job.

**Integration with Kueue:** the placement controller should plug in through Kueue's
extension points (AdmissionCheck, and MultiKueue's dispatcher options) instead of
replacing Kueue. Confirm in a spike before building on any particular API.

### 7.2 Checkpoint interval

The interval follows the Young/Daly approximation:
`T ≈ √(2 × C × M)`, where `C` is the time to write a checkpoint and `M` is the mean
time between preemptions, measured per pool. Checkpoints are written asynchronously
so training does not stop while they upload.

Resuming on another cloud requires the same image digest, restored dataloader
position and RNG state. The resume test (demo 1) checks that the loss curve after
resume continues from where it stopped.

### 7.3 Inference cold start

A vLLM image is about 10 GB and an 8B model is about 16 GB of weights. Options, each
benchmarked separately:

1. Baseline: full image pull, weights downloaded from object storage.
2. Lazy image pulling (SOCI on AWS, image streaming on GKE).
3. Weights pre-staged on local NVMe or a cached volume.
4. Model streaming straight into GPU memory.

`tier: interactive` keeps one warm replica; `tier: batch` scales to zero and accepts
the cold start.

### 7.4 Autoscaling signal

CPU is meaningless for LLM serving. GPU memory is always near full, because vLLM
reserves about 90% of it for the KV cache by default. Nebula scales on **queue depth
and KV-cache utilization** from vLLM's metrics, through KEDA, with TTFT p95 as the
guardrail. Requests are routed by the Gateway API inference extension, which prefers
replicas that already hold a request's prefix in cache.

### 7.5 GPU sharing and isolation

| Tier | Mechanism | Isolation | Built |
|---|---|---|---|
| Shared dev | Time-slicing | Compute is shared; **no memory isolation** | Yes (workspaces) |
| Partitioned | MIG | Memory and compute isolated | No: L4 has no MIG; needs A100/H100 |
| Dedicated | Whole GPU | Full | Yes (training, production serving) |
| Hard tenant | Separate node pool or cluster | Node level | Documented only |

### 7.6 Workspace problems

- **Idle detection** has to combine several signals; any single one gives false
  positives (a training loop in a notebook has no keyboard activity).
- **Zone pinning**: the volume lives in one zone. If that zone has no GPU capacity,
  the restart waits or the user is offered a snapshot-and-move.
- **Access**: browser access through oauth2-proxy and the Gateway API, so only the
  owner reaches a workspace. SSH uses short-lived certificates signed by Nebula,
  never stored keys.

### 7.7 Hub-to-spoke connectivity

Spokes run agents that pull from the hub (Argo CD agent mode, Kueue's MultiKueue
connection with scoped credentials). Spoke API servers stay private.

### 7.8 Identity across clouds

EKS Pod Identity and GKE Workload Identity inside each cloud. For cross-cloud access
(a GKE pod reading S3), AWS IAM trusts GKE's OIDC issuer. No access keys exist
anywhere in the system.

### 7.9 Cost attribution

Cloud bills (AWS Cost and Usage Report, GCP BigQuery billing export) report
node-hours. The cost service allocates them to pods by GPU-seconds and to projects by
namespace, using OpenCost for the live estimate and billing exports to reconcile.
Unallocated GPU time is reported as **idle cost**, its own line on the dashboard.

### 7.10 Agent safety

- Tools are intent-level (`submit_finetune`, `explain_why_pending`), never a
  pass-through to `kubectl`.
- Every write tool supports dry-run and returns estimated cost and placement.
- Writes require an idempotency key, because agents retry.
- Agents act on behalf of a person (OAuth on the MCP server) and never have more
  permissions than that person.
- Budgets and approval thresholds apply to agents exactly as to people; policy can
  lower the threshold for agents.
- `explain_why_pending` turns Kueue conditions, scheduler events and autoscaler
  messages into plain sentences. It is the tool agents use most.

### 7.11 GPU stockouts

GPU capacity is often unavailable. Each pool has a capacity timeout and a fallback
chain. Failures are recorded per cluster and pool, and feed the placement score.

## 8. Demos and acceptance criteria

Each demo has a recorded video of about 2 minutes, a README section and a results
table. Numbers are measured, never estimated.

| # | Demo | Done when | Numbers reported |
|---|---|---|---|
| 1 | **Kill the node**: preempt a spot node during QLoRA fine-tuning | Run resumes on the other cloud and finishes; loss curve is continuous | Progress lost (min), time to resume, total cost vs on-demand |
| 2 | **Zero to first token** | All four cold-start options benchmarked on the same model | Cold start p50/p95 per option |
| 3 | **Load test** | Traffic ramp scales replicas up and down on queue/KV signals | TTFT and TPOT p95 under load, replicas over time, cost per 1M tokens |
| 4 | **Agent on call**: Claude via MCP diagnoses a pending job and requests a costly fix | Approval shown and granted in web UI; audit log entry complete | Time from question to resolution |
| 5 | **Idle workspace**: start a GPU notebook and walk away | Auto-stop fires; restart restores files on the same volume | Idle GPU-hours saved, restart time |

## 9. Observability

- **GPU**: DCGM exporter (utilization, memory, power, XID errors).
- **Inference**: vLLM metrics (TTFT, TPOT, queue depth, KV-cache usage, tokens/s).
- **Training**: step time, tokens/s, checkpoint duration, attempts per run.
- **Platform**: placement decisions and scores, admission wait, capacity failures,
  workspace idle time.
- Prometheus agents on spokes remote-write to VictoriaMetrics on the hub. Grafana
  dashboards are embedded in the web UI.

## 10. Security

- OIDC sign-in (GitHub or Google as identity provider) for the web UI, CLI and MCP.
- Project-scoped RBAC enforced in the API server, mirrored as Kubernetes RBAC on
  spokes.
- OPA policies: allowed images and registries, maximum GPUs per request, pools per
  project.
- No static cloud credentials (section 7.8); secrets that must exist live in cloud
  secret managers, synced by External Secrets.
- Network policies isolate project namespaces; workspaces are reachable only through
  the authenticated proxy.
- Audit log of every write, by people and agents alike.

## 11. Cost plan

Prices change; check them before each phase.

- **Hub**: one zonal GKE cluster, covered by GKE's free-tier credit for one cluster.
- **EKS spoke**: about $73/month for the control plane; delete it between work
  sessions if credits run low.
- **GPUs**: NVIDIA L4 on both clouds (GCP G2, AWS G6), spot by default. One L4 serves
  an 8B model and fine-tunes one with QLoRA.
- **Rules**: GPU nodes scale to zero outside demos and benchmarks; budget alerts on
  both clouds; `make down` removes everything billable.
- **Development**: most work happens on a local kind cluster with CPU-only fakes
  (small models, vLLM's CPU backend), and moves to GPUs only to measure.

## 12. Milestones

Web UI pages are built in the same milestone as their backend.

| # | Milestone | Includes | Exit criteria |
|---|---|---|---|
| M1 | Foundation and serving | OpenTofu for both clouds, Argo CD, observability, API skeleton, one ModelDeployment, UI: Overview and Deployments with chat playground | `make up` produces a working endpoint and dashboard |
| M2 | Serving performance | Cold-start options, KEDA autoscaling, inference gateway | Demos 2 and 3 recorded |
| M3 | Workspaces | Workspace controller, Jupyter then VS Code and SSH, idle auto-stop, UI: Workspaces | Demo 5 recorded |
| M4 | Training and placement | Kueue/MultiKueue, TrainingRun, checkpoint/resume, placement controller, UI: Training runs | Demo 1 recorded |
| M5 | Agents | MCP server, approvals, audit log, UI: Agent activity and approvals | Demo 4 recorded |
| M6 | Polish | Crossplane claims, cost page, ADRs, README, videos | README shows all five demos with results |

## 13. Architecture decision records

Each becomes a file in `docs/adr/`. All are **proposed** until the related milestone.

| ADR | Decision | Main reason |
|---|---|---|
| 001 | Go for API, controllers, CLI and MCP server | Kubernetes ecosystem, controller-runtime |
| 002 | TanStack single-page app for the web UI, as a pure API client | No UI server; loaders prefetch in parallel; no logic outside the API |
| 003 | Hub-and-spoke with pull-based spokes | Private spoke APIs; hub outage does not stop workloads |
| 004 | Kueue + MultiKueue over Volcano | Upstream SIG project, multi-cluster support |
| 005 | Placement as a Kueue extension, not a custom scheduler | Reuse admission and fairness; own only cost logic |
| 006 | Kubeflow Trainer v2 / JobSet for training | Standard, integrates with Kueue |
| 007 | KServe + vLLM + inference gateway over raw vLLM | Routing, autoscaling, rollouts; raw vLLM kept as benchmark baseline |
| 008 | Scale on queue depth and KV cache, not GPU or CPU | Those are the signals that track latency |
| 009 | Own Workspace controller over Kubeflow Notebooks | One resource for Jupyter, VS Code and SSH; no full Kubeflow |
| 010 | Karpenter on AWS, auto-provisioning on GKE | Native, fastest GPU provisioning on each cloud |
| 011 | Crossplane for tenant infrastructure; OpenTofu for bootstrap | Kubernetes-native self-service; tofu before clusters exist |
| 012 | VictoriaMetrics on the hub | Cheap multi-cluster metrics with long retention |
| 013 | CRDs for intent, Postgres for audit, cost and history | Keep etcd small; query history with SQL |
| 014 | MCP tools at intent level with dry-run, budgets and approval | Bounded blast radius for agents |
| 015 | OpenAPI contract first, with a mock server | UI, CLI and MCP work before the Go API exists; one source of truth |
| 016 | Request log in Postgres for audit and idempotency | Dual write without a shared transaction; safe retries for agents |
| 017 | Own console components, not a component registry | Registry spike: +26% JS, 11.5k lines, 9 e2e failures |

## 14. Open questions

- Which regions? Choose where both clouds have L4 spot capacity and the hub is close
  to both.
- Which MultiKueue dispatch and AdmissionCheck APIs fit the placement controller?
  (Spike in M4.)
- Which base model? An 8B open-weight model with a permissive license (for example
  Qwen3-8B or Llama 3.1 8B).
- How far to take model evaluation before deploy: a simple eval gate in M6, or
  nothing?
- Logs and traces: add Loki and Tempo, or stop at metrics?

## 15. Known limitations

- Time-sliced workspaces share GPU memory; one user can cause an out-of-memory error
  for another.
- Single-GPU training only; no multi-node jobs.
- The hub is a single cluster; it is not highly available.
- Cost figures from OpenCost are estimates until reconciled with billing exports,
  which lag by up to a day.
