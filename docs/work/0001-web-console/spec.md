---
id: 0001
status: accepted         # draft | accepted | rejected
intent: ./intent.md
adrs: [../../adr/0002-web-ui-tanstack-spa.md, ../../adr/0015-api-contract-first.md]
accepted_by: Siripat
accepted_on: 2026-12-14
---

# Spec: Web console on TanStack with an OpenAPI contract and mock API

## Summary

A Vite single-page app in `web/` built on TanStack Router, Query and Table, with
shadcn/ui, Tailwind and Motion, styled in the B + C direction
(`prototype/directions/hybrid.html`). It talks only to the Nebula API described by
`api/openapi.yaml`. Until the Go API exists, a small mock server in `api/mock/`
implements that contract with realistic, stateful data and a streaming chat reply.
M1 delivers the app shell, Overview, and Deployments with a detail page and chat
playground.

## Requirements

**Functional**

1. `api/openapi.yaml` (OpenAPI 3.0.3) defines every endpoint the M1 pages use; the
   console's API client and types are generated from it, never written by hand.
2. `pnpm dev` in `web/` starts the console and the mock server together; the
   console works with no cloud account and no network access beyond fonts.
3. App shell: dark sidebar with page links and live counts, project switcher, and
   a page header; every page is reachable by URL and keyboard.
4. Overview shows, from the API: spend per hour split by category, today's spend,
   month-to-date against budget with a forecast; the hub-and-spoke map with GPUs
   busy, cost per hour, workloads and queue per cluster; a "Running now" table
   sorted by cost.
5. Deployments list: name, model, cloud, replicas, status, requests per second,
   p95 time to first token, burn rate. Sortable, filterable by status and cloud.
6. Deployment detail: summary, metrics (time to first token, tokens per second,
   requests per second, replicas over the last hour) and a Playground tab.
7. Playground: send a prompt, see the reply stream token by token, stop it
   mid-stream, and see time to first token and tokens per second for that reply.
8. New deployment: a form that calls the API with `dryRun=true` first and shows
   where it would run and its estimated cost per hour, then creates it.
9. Every data view has loading, empty and error states; an API error shows the
   problem's `title` and `detail` and a retry action.
10. Overview and Deployments refresh live: data refetches every 5 s while the tab is
    visible and stops when it is hidden.
11. The mock can be switched to scenarios (`healthy`, `empty`, `degraded`,
    `slow`, `errors`) by environment variable, for tests and demos.

**Non-functional**

- Performance: initial JS for the Overview route ≤ 180 KB gzipped; each other
  route is a separate chunk. No request waterfalls: route loaders start every
  query a page needs in parallel. Lists over 100 rows are virtualized.
  Overview is interactive in under 1.5 s on a local production build
  (Lighthouse, desktop profile).
- Accessibility: WCAG 2.2 AA. Text contrast ≥ 4.5:1, visible focus on every
  control, the map has a text alternative and a table equivalent, motion honors
  `prefers-reduced-motion`.
- Type safety: TypeScript strict; no `any` in app code; a contract change that
  breaks the UI fails `pnpm typecheck`.
- No secrets in the app; the mock accepts any bearer token.

## Design

### Contract: data shapes

All paths are under `/api/v1/projects/{project}`. Money is USD as a JSON number,
rounded to 4 decimals, and is a display estimate, not a bill. Lists use
`?limit=&cursor=` and return `{ items, nextCursor }`. Errors are
`application/problem+json` (RFC 9457): `type`, `title`, `status`, `detail`.

```yaml
Cluster:
  name: gke-spoke-us-central1
  cloud: gcp | aws
  region: us-central1
  role: hub | spoke
  gpus: { total: 12, busy: 8, type: L4 }
  usdPerHour: 2.67
  queue: { waiting: 1, reason: "waiting for a spot L4" }
  connected: true            # spoke has pulled from the hub in the last 60 s
  lastSeen: 2026-12-14T09:30:00Z

Workload:                    # one row in "Running now", any kind
  kind: TrainingRun | ModelDeployment | Workspace
  name: qwen-support-lora
  cluster: gke-spoke-us-central1
  gpus: { count: 2, type: L4, capacity: spot | on-demand }
  status: { phase: Running | Pending | Idle | Failed | Succeeded, message: "Step 1,840 of 3,000" }
  usdPerHour: 1.06

SpendSummary:
  usdPerHour: 4.12
  byCategory: [{ category: training | inference | workspaces | idle, usdPerHour: 1.90 }]
  todayUsd: 61.40
  monthToDateUsd: 412
  monthBudgetUsd: 1000
  monthForecastUsd: 880

Deployment:                  # mirrors design.md §4.5 plus observed status
  name, model, runtime, tier, pool, cluster, cloud
  replicas: { min, max, ready }
  slo: { ttftP95Ms }
  status: { phase: Ready | Scaling | Pending | Failed, message }
  metrics: { requestsPerSecond, ttftP95Ms, tokensPerSecond }
  usdPerHour
  endpoint: https://…/v1      # OpenAI-compatible base URL

MetricSeries:
  metric: ttft_p95_ms | tokens_per_second | requests_per_second | replicas
  stepSeconds: 60
  points: [[unixSeconds, value]]

Placement:                   # dry-run answer, shared later with TrainingRun
  chosen: { cluster, pool, usdPerHour, reason }
  candidates: [{ cluster, pool, usdPerHour, waitSeconds, score, rejected?: reason }]
```

### Contract: endpoints for M1

| Method and path | Used by |
|---|---|
| `GET /projects` | project switcher |
| `GET …/spend/summary` | Overview spend meter |
| `GET /clusters` | Overview map (clusters are platform-wide; workloads are filtered to the project) |
| `GET …/workloads?phase=Running&sort=-usdPerHour` | Overview table, sidebar counts |
| `GET …/deployments` | Deployments list |
| `POST …/deployments?dryRun=true` | New deployment: placement preview |
| `POST …/deployments` | New deployment: create |
| `GET …/deployments/{name}` | Deployment detail |
| `GET …/deployments/{name}/metrics?metric=&window=1h` | Metrics tab |
| `POST …/deployments/{name}/chat` | Playground; `text/event-stream` reply |

The chat stream sends `delta` events (`{ "text": "…" }`) and one final `done`
event (`{ "ttftMs": 312, "tokensPerSecond": 41.8, "outputTokens": 180 }`). The Go
API later proxies this to the vLLM OpenAI-compatible endpoint; the UI never calls
a model endpoint directly (design.md §5.1, one API).

### Repository layout

```
api/
  openapi.yaml               source of truth (ADR 0015)
  mock/                      Hono server implementing the contract
    scenarios/               healthy, empty, degraded, slow, errors
web/
  src/
    api/gen/                 generated by @hey-api/openapi-ts (not committed)
    routes/                  TanStack Router file routes
      __root.tsx             app shell
      _project.tsx           pathless layout: resolves the project into the route context
      _project/index.tsx     Overview
      _project/deployments/index.tsx  list
      _project/deployments/$name.tsx  detail: summary | metrics | playground (search param ?tab=)
    features/
      overview/              SpendMeter, TopologyMap, RunningTable
      deployments/           DeploymentTable, MetricsPanel, Playground, NewDeploymentForm
    components/ui/           shadcn components (owned code)
    components/              CloudBadge, StatusPill, BurnRate, EmptyState, ProblemState
    styles/tokens.css        design tokens (below)
```

### Data flow

```
route loader ──ensureQueryData(queryOptions from codegen)──▶ TanStack Query cache
     │                                                           │
     └─ all queries for the page start in parallel               ▼
component ── useSuspenseQuery(same options) ── renders; refetchInterval 5 s
mutations ── invalidate the matching query keys on success
playground ── fetch + ReadableStream over SSE (not a query; local state)
```

- Generated `queryOptions` factories from Hey API are the only way components
  read data, so cache keys come from the contract, not from hand-written strings.
- Route search params (filters, sort, tab) are validated with Zod in the route
  definition, so a shared URL restores the exact view.
- The Overview map is an SVG component laid out from `Cluster[]`: the hub on the
  left, spokes stacked on the right. With more than 4 spokes it falls back to the
  table view. It has a "Show as table" toggle for screen readers.

### Design tokens (from the chosen direction)

| Token | Value | Use |
|---|---|---|
| `--canvas` | `#f4f6f8` | page background |
| `--surface` | `#ffffff` | panels |
| `--ink` | `#172330` | text, sidebar, hub node, primary button |
| `--rule` | `#dfe4ea` | borders, empty bar track |
| `--muted` | `#5b6876` | secondary text |
| `--gcp` / `--aws` | `#2f6fde` / `#d9661f` | cloud identity only |
| `--ok` / `--ok-bg` | `#2e7d68` / `#e6f2ee` | healthy status |
| `--warn` / `--warn-bg` | `#9a6212` / `#fbf1e3` | needs attention |
| `--bad` / `--bad-bg` | `#b42318` / `#fdecea` | failed |
| `--s1` `--s2` `--s3` | `#172330` `#56657a` `#9aa8b6` | spend categories, one ink ramp |

Type: Red Hat Display (headings, big numbers) and Red Hat Text (everything else),
tabular figures in every number column. Radius 12 px for panels, 6–8 px for
controls. Color carries meaning only: clouds and status. Motion (the `motion`
package) is used for live state only: the map's pull animation, number changes in
the spend meter, tab and dialog transitions. Tables and forms do not animate. Light
theme only in M1; all colors are tokens so a dark theme is a token swap later.
Charts follow the dataviz skill and are validated with its checker.

### Libraries

| Need | Choice | Why |
|---|---|---|
| Build | Vite, React 19, TypeScript strict, pnpm | Fast dev server; plain static build |
| Routing | TanStack Router (file routes, code splitting) | Type-safe params and search params; loaders |
| Server state | TanStack Query | Caching, polling, invalidation |
| Tables | TanStack Table + TanStack Virtual | Headless, fits shadcn; virtualized long lists |
| Client codegen | `@hey-api/openapi-ts` with the TanStack Query plugin, pinned | Generates `queryOptions` that loaders and components share |
| Components | shadcn/ui on Radix, Tailwind v4 | Accessible primitives, code we own |
| Charts | shadcn charts (Recharts) | Small series only; styled with the tokens |
| Motion | `motion` (`motion/react`) | React-first, small, respects reduced motion |
| Forms and validation | React Hook Form + Zod | Zod also validates route search params |
| Mock server | Hono on Node, typed with the generated types | Stateful, streams SSE, scenario switch |
| Tests | Vitest + Testing Library; Playwright + axe-core | Unit, end-to-end and accessibility |

## Alternatives considered

| Option | Why not |
|---|---|
| Next.js (design.md ADR 002 as proposed) | The console is behind login and needs no SEO; SSR and server components add a server to run and secure, and put logic outside the API. See ADR 0002. |
| TanStack Start (stable since Oct 2026) | Adds SSR and server functions that this console does not need. Start is built on TanStack Router, so moving later keeps the routes. |
| Orval for codegen | Generates hooks rather than options; options are what route loaders need. Much larger output. |
| Prism mock from the spec | Returns static examples: no state between create and list, no streaming chat, no scenarios. OpenAPI 3.1 support unclear. |
| MSW in the browser | Only the browser sees it; the CLI and MCP server cannot use it before the Go API exists. |
| Hand-written SVG charts (as in the prototype) | Fine for two charts; the metrics tab needs axes, tooltips and resizing, which a library already does well. |
| Dark theme in M1 | Doubles visual review; light reads better in README screenshots. Tokens keep it cheap to add. |

## Risks

- **Hey API is 0.x**: breaking changes between minors. Pin the exact version and
  upgrade on purpose.
- **Mock drift**: the mock could answer with shapes the contract does not allow.
  Mitigation: a contract test validates every mock response against
  `openapi.yaml`; the same test later runs against the Go API.
- **OpenAPI 3.0.3 vs 3.1**: 3.0.3 is chosen so Go server generators (for example
  oapi-codegen) work in M1; check their 3.1 support again before upgrading.
- **Polling cost**: 5 s polling from many tabs could load the real API. Polling
  stops on hidden tabs; the API can later add SSE for status.
- **Security**: the playground sends user text through the API; the UI renders
  model output as text, never HTML.
- **Map scale**: the SVG layout is designed for 1 hub and up to 4 spokes; more
  falls back to a table.
- **Scope**: the New deployment form pulls placement into M1 UI. If it slips, it
  moves to its own work item; the rest of M1 does not depend on it.

## Verification approach

| Requirement | Surface |
|---|---|
| 1 | `pnpm gen && pnpm typecheck`; a deliberate contract change breaks the build |
| 2, 11 | Fresh clone: `pnpm i && pnpm dev`; each scenario loads |
| 3–9 | Playwright end-to-end against the mock, one spec per page, run per scenario |
| 7 | Playwright: tokens appear incrementally; stop ends the stream; TTFT shown |
| 10 | Playwright with fake timers: refetch at 5 s, none while hidden |
| Contract | Mock responses validated against `openapi.yaml` in Vitest |
| Performance | `vite build` bundle report; Lighthouse on the production build |
| Accessibility | axe-core in each Playwright page test; manual keyboard pass; `accessibility-audit` skill before the PR |
| Visual direction | Screenshots of each page compared with `prototype/directions/hybrid.html`; `design-critique` skill review |
