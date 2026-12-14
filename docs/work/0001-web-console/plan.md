---
id: 0001
status: built            # draft | accepted | rejected | built | shipped
spec: ./spec.md
accepted_by: Siripat
accepted_on: 2026-12-14
pr: https://github.com/siripat01/nebula/pull/1
---

# Plan: Web console on TanStack with an OpenAPI contract and mock API

Toolchain: Node 22 (the version installed here), pnpm through Corepack, one pnpm
workspace with two packages: `web` and `api/mock`. Biome for lint and format.

## Files that change

- `package.json`, `pnpm-workspace.yaml`, `.nvmrc`, `biome.json`,
  `tsconfig.base.json`: new workspace root; scripts `dev`, `gen`, `typecheck`,
  `lint`, `test`, `e2e`, `build`, `size`.
- `.gitignore`: add `node_modules/`, `dist/`, `web/src/api/gen/`,
  `playwright-report/`, `test-results/`.
- `api/openapi.yaml`: new; the M1 contract from spec.md (schemas, 10 operations,
  problem+json, examples).
- `api/mock/`: new package. `src/server.ts` (Hono app), `src/routes/*.ts` (one file
  per resource), `src/state.ts` (in-memory store), `src/chat.ts` (SSE stream),
  `src/scenarios/{healthy,empty,degraded,slow,errors}.ts`, `test/contract.test.ts`.
- `web/`: new package. `vite.config.ts` (router plugin, `/api` proxy to the mock),
  `openapi-ts.config.ts`, `components.json` (shadcn), `index.html`,
  `src/main.tsx`, `src/router.tsx`, `src/query.ts`, `src/styles/tokens.css`,
  `src/routes/{__root,_project}.tsx` (`_project` is the pathless layout that resolves the
  project), `src/routes/_project/index.tsx`, `src/routes/_project/deployments/{index,$name,new}.tsx`,
  `src/features/overview/*`, `src/features/deployments/*`, `src/components/*`,
  `src/components/ui/*` (shadcn), `e2e/*.spec.ts`, `playwright.config.ts`,
  `.size-limit.json`.
- `CLAUDE.md`: the Commands section gets the real commands.
- `README.md`: a short "Run the console" section with a screenshot.
- `docs/work/0001-web-console/plan.md`, `docs/work/README.md`: status updates.

Added during the build (reconciled with the merged diff on 2026-12-14):

- `.claude/skills/verify/`: the project verify skill from step 17 (scripts start the
  mock and the console, drive Overview, Deployments and the Playground).
- `docs/work/0001-web-console/evidence/`: Lighthouse, keyboard, accessibility,
  verify-skill and fresh-clone records; `docs/images/console-overview.png` for the
  README.
- `api/mock/openapi-ts.config.ts`, `api/mock/.gitignore`: the mock generates its
  types from the same contract with the same generator as `web`.
- `api/mock/src/derive.ts`: workload rows, cluster totals and spend are derived on
  read from one record per entity (review finding Q3).
- `web/src/api/queries.ts`, `web/src/api/poll.ts`: the only query factories, with
  the polling policy (review finding Q2).
- `web/src/components/data-table.tsx`: the shared table shell (review finding Q5).
- `web/e2e/support/`: an in-process mock harness that isolates state per spec.
- `web/scripts/size-config.mjs` (writes the gitignored `.size-limit.json` from the
  Vite manifest), `web/scripts/lighthouse.mjs`, `web/public/favicon.svg`,
  `web/biome.json`.
- `api/openapi.yaml` lists 9 operations: the dry run shares `createDeployment`.

Follow-ups, not in this item: split `api/openapi.yaml` schemas into `$ref` files;
give the dry run its own operation (removes the `Placement | Deployment` union in
the form); a GPU pools endpoint (the form hardcodes two pools); one unexplained
`keyboard.spec.ts` failure in a full run under load (24 of 24 in isolation).

## Order of work

Each step ends in a check. Steps 1–6 need no UI; steps 7 onward need the mock.

1. **Workspace root.** Corepack pnpm, root files, Biome, base tsconfig.
   → check: `pnpm i && pnpm lint && pnpm typecheck` exit 0 on an empty workspace.
2. **Contract.** Write `api/openapi.yaml` with every schema and operation in
   spec.md, each with an example. → check: `pnpm exec redocly lint
   api/openapi.yaml` reports no errors.
3. **Codegen.** `@hey-api/openapi-ts` (exact version pinned) with the client and
   TanStack Query plugins into `web/src/api/gen/`. → check: `pnpm gen &&
   pnpm typecheck` pass; renaming a field in the spec makes `typecheck` fail
   once a later step uses it (re-checked at step 10).
4. **Mock server, healthy scenario.** Hono routes for all 10 operations over an
   in-memory store seeded with the hybrid prototype's data; create adds to the
   store. → check: `curl` each GET returns 200 with the seeded data;
   `POST …/deployments` then `GET …/deployments` lists the new one.
5. **Contract test.** Vitest bundles the spec and validates every mock response
   (status, content type, body) with Ajv. → check: test passes; changing one mock
   field to a wrong type makes it fail.
6. **Chat stream and scenarios.** SSE `delta`/`done` events with realistic
   timing; `NEBULA_MOCK_SCENARIO` selects empty, degraded, slow (adds 1.5 s
   latency) or errors (problem+json 503). → check: `curl -N` shows tokens arriving
   over time; each scenario's responses pass the contract test.
7. **Web scaffold and tokens.** Vite + React 19 + TypeScript strict, Tailwind v4,
   shadcn init, `tokens.css` from spec.md, Red Hat fonts self-hosted through
   Fontsource. → check: `pnpm --filter web build` passes; a temporary token page
   matches the prototype colors and type in a screenshot.
8. **Router, Query and app shell.** File routes with code splitting, QueryClient
   with `refetchInterval` policy, root layout with sidebar, live counts, project
   switcher and header; Vite proxies `/api` to the mock; root `pnpm dev` starts both
   (via `concurrently`). → check: Playwright reaches every page from the sidebar
   using only the keyboard.
9. **Shared components.** CloudBadge, StatusPill, BurnRate, EmptyState,
   ProblemState, Skeleton. → check: Vitest + Testing Library cover each state;
   axe reports no violations on a page that renders all of them.
10. **Overview.** Loader prefetches spend, clusters and workloads in parallel;
    SpendMeter, TopologyMap (with "Show as table") and RunningTable.
    → check: `e2e/overview.spec.ts` passes for healthy, empty and errors; the
    network log shows the three requests start together.
11. **Deployments list.** TanStack Table with sort and filters held in validated
    search params; virtualized above 100 rows. → check: `e2e/deployments.spec.ts`:
    sort and filter survive a reload; a 500-row mock renders under 50 DOM rows.
12. **Deployment detail and metrics.** Summary, metrics charts (shadcn charts),
    tab in `?tab=`. → check: e2e opens each tab from a URL; chart colors pass the
    dataviz checker.
13. **Playground.** Fetch + ReadableStream over SSE, stop button, TTFT and
    tokens per second from the `done` event, output rendered as text.
    → check: `e2e/playground.spec.ts`: text grows over at least 3 frames, stop
    ends it, metrics appear; an HTML payload shows as literal text.
14. **New deployment.** React Hook Form + Zod; dry run shows placement and cost;
    create invalidates the list. → check: `e2e/new-deployment.spec.ts`: the dry run
    shows the chosen cluster, and after creating, the list shows the new row.
15. **Live refresh.** → check: Playwright with a mocked clock sees a refetch at
    5 s, and none while `document.visibilityState` is hidden.
16. **Budgets and accessibility.** size-limit on the Overview chunk set; Lighthouse
    on `vite preview`; axe in every e2e spec. → check: `pnpm size` ≤ 180 KB gzip;
    Lighthouse TTI < 1.5 s (desktop); zero axe violations.
17. **Docs and verify skill.** Update `CLAUDE.md` Commands and `README.md`; create
    the project verify skill with `/create-verification-skill`. → check: on a
    fresh clone, following the README reaches a working console; the verify skill
    drives the Overview end to end.

Then the factory Review stage: `/deslop`, `pstack:no-comments`, `pstack:thermos`
with `REVIEW.md`, `design-critique` and `accessibility-audit` on the screenshots,
and the PR.

## Risks

- **Hey API output or plugin options change between 0.x versions.** Pin the exact
  version; if the TanStack Query plugin blocks progress, generate types and the
  SDK only and write `queryOptions` wrappers by hand in one file.
- **Tailwind v4 and shadcn mismatches.** Follow shadcn's Vite + Tailwind v4 guide
  exactly; if a component breaks, copy it from the registry and fix it locally
  (the code is ours anyway).
- **SSE buffered by the Vite proxy.** The mock sends `Cache-Control: no-cache` and
  flushes per event; if the proxy still buffers, the playground calls the mock
  origin directly in development only.
- **Playwright on Linux arm64.** Use Playwright's bundled Chromium; if it cannot
  install, point it at the Chromium already in `~/.cache/ms-playwright`.
- **Bundle budget missed** (Recharts is large). Charts load only in the metrics
  tab chunk; if still over, swap to a lighter chart library for that tab.
- **Scope.** If step 14 runs long, it moves to its own work item; steps 15–17 do
  not depend on it.

## Proof

| Requirement | Surface | Passes when |
|---|---|---|
| F1 contract and codegen | `pnpm gen && pnpm typecheck` | exits 0; a renamed field in `openapi.yaml` makes typecheck fail |
| F2 local dev | fresh clone | `pnpm i && pnpm dev` serves the console at `localhost:5173` with data, no cloud credentials set |
| F3 app shell | Playwright `shell.spec.ts` | every page reached by keyboard; each URL loads directly |
| F4 Overview | Playwright `overview.spec.ts` | meter shows $4.12/h and 4 categories; map shows hub + 2 spokes; table sorted by cost (healthy) |
| F5 Deployments list | Playwright `deployments.spec.ts` | sort and filters change the rows and survive reload |
| F6 detail and metrics | Playwright `deployment-detail.spec.ts` | each tab loads from its URL; 4 charts render with data |
| F7 playground | Playwright `playground.spec.ts` | text grows over ≥ 3 frames; stop ends it; TTFT and tokens/s shown |
| F8 new deployment | Playwright `new-deployment.spec.ts` | dry run shows chosen cluster and $/h; created deployment appears in list |
| F9 states | Playwright, `empty` and `errors` scenarios | each page shows its empty state, or the problem title, detail and a working retry |
| F10 live refresh | Playwright with mocked clock | refetch at 5 s; none while hidden |
| F11 scenarios | Vitest contract test, per scenario | every response matches `openapi.yaml` |
| NFR performance | `pnpm size`, Lighthouse on `vite preview` | Overview ≤ 180 KB gzip; TTI < 1.5 s desktop; list of 500 rows keeps < 50 rows in the DOM |
| NFR accessibility | axe in every e2e spec, `accessibility-audit` skill | zero axe violations; keyboard pass recorded in the PR |
| NFR type safety | `pnpm typecheck`, Biome | strict mode, no `any` in `web/src` outside `api/gen` |
| Visual direction | screenshots vs `prototype/directions/hybrid.html` | reviewed with `design-critique`; differences explained in the PR |
