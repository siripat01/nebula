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

- Prototype screenshots: open `prototype/index.html` in a browser. It is
  throwaway and uses mock data.
- Add build, test and lint commands here as they come to exist.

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
