# Nebula

A multi-cloud GPU platform (AWS EKS + GCP GKE) for training, fine-tuning, serving
and observing AI workloads, with a web UI, CLI and an MCP server for agents.
Portfolio project for AI infrastructure roles. Status: design and UI prototype;
no backend code yet.

## Read first

- `docs/design.md`: goals, architecture, engineering problems, demos, milestones.
- `docs/work/README.md`: work items and their stage.
- `REVIEW.md`: what every PR is checked against.

## How work flows

AI-native SDLC: intent → spec → plan → build → verify → review → deploy →
maintain. Run `/factory` (`.claude/skills/factory/`). Each stage commits an
artifact in `docs/work/NNNN-slug/`; the user accepts intent, spec and plan before
the next stage. No code without an accepted `plan.md`. Building uses
`/poteto-mode` with the project playbooks in `.agents/playbooks/`.

## Commands

Run from the repo root. Node 22 with Corepack; the web app and the mock API are pnpm workspaces.

- `corepack pnpm i`: install.
- `pnpm dev`: mock API on :4010 and console on :5173. `NEBULA_MOCK_SCENARIO=healthy|empty|degraded|slow|errors pnpm dev` picks the data.
- `pnpm gen`: regenerate the API client from `api/openapi.yaml`. Every other script runs it first.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`: Biome and Redocly, `tsc`, Vitest (includes the mock contract test).
- `NEBULA_CONTRACT_BASE_URL=http://localhost:4010 pnpm --filter @nebula/mock test`: run the contract test against a server that is already running (in the scenario `NEBULA_MOCK_SCENARIO` names) instead of the in-process mock. The create cases write to it.
- `pnpm e2e`: Playwright with axe, on private ports; needs `pnpm --filter @nebula/web exec playwright install chromium` once.
- `pnpm build` then `pnpm size`: production build, then the 180 KB gzip budget for Overview's JavaScript.
- `pnpm --filter @nebula/web perf`: Lighthouse (desktop) on `vite preview`.
- `/verify`: drive the console in a real browser (`.claude/skills/verify/`).
- Prototype screenshots: open `prototype/index.html` in a browser. It is throwaway.

## Conventions

- Go for API, controllers, CLI and MCP server; the web UI is a Vite + TanStack
  single-page app (ADR 0002). `api/openapi.yaml` is the API source of truth (ADR 0015).
- Kubernetes CRDs hold intent; Postgres holds audit, cost and history.
- Decisions go in `docs/adr/NNNN-title.md`.
- Never create or change cloud resources (`make up`, `tofu apply`, `kubectl apply`
  to EKS/GKE) without the user's explicit go in the current conversation.
- GPUs scale to zero by default; credits are limited.

## Things Claude gets wrong

<!-- Add an entry the second time Claude makes the same mistake (pstack:correct). -->

@.claude/pstack-models.md
