---
name: verify
description: Drive the Nebula web console in a real Chromium against the mock API to prove a change works. Use after any edit to web/ or api/mock/, before declaring done, or when asked to run, screenshot or verify the console. Checks the M1 pages (Overview numbers, Deployments list, Playground stream).
---

# Verify the Nebula console

The console is a Vite + React app in `web/`. It talks to a Hono mock API in `api/mock/` that serves
`api/openapi.yaml`. There is no real backend yet. Verification starts both, then drives the pages with
Playwright, the way a user does: clicks, typing, reading what is on screen.

Run everything from the repo root. The skill uses its own ports (mock 4410, web 5410) so it never collides
with `pnpm dev` (4010, 5173) or the e2e suite (4288, 5288). If either port is already taken, `up.sh` refuses
to start. Do not drive an instance you did not start.

## Launch

```
.claude/skills/verify/scripts/up.sh [scenario]
```

`scenario` is `healthy` (default), `empty`, `degraded`, `slow` (adds 1.5 s latency) or `errors` (503s).
It installs from the lockfile, generates the API client, starts the mock and `vite` in their own process groups,
and returns when the web server serves the page and its `/api` proxy reaches the mock (status 200, or 503 under `errors`). State lives in
`.verify-run/` (logs: `mock.log`, `web.log`). Both folders are gitignored. Nothing needs seeding: the mock
seeds its in-memory store at start, so every launch begins from the same data.

## Doctor

```
.claude/skills/verify/scripts/doctor.sh
```

Read-only. Prints `ok` or `FAIL` for: processes alive, mock answering, web serving, `/api` proxied, Chromium
installed (`pnpm --filter @nebula/web exec playwright install chromium` if not). Under `errors` the mock and the
proxy count as healthy when they answer a 503 `application/problem+json`. Run it first whenever a drive
fails. Exit code 0 means the instance is worth driving.

## Drive

```
node .claude/skills/verify/scripts/drive.mjs [overview|deployments|playground ...]
```

With no names it runs all three journeys against the `healthy` scenario and exits 1 if any fails. It asserts
the seeded numbers, so it refuses to run on another scenario. To look at other scenarios, launch with
`up.sh degraded` (and so on) and write a one-off Playwright script using the handles in `features/`.
Selectors are ARIA roles and labels, as in `web/e2e/*.spec.ts`. Read a feature file for the handles before
you extend the script.

| Journey | Proves | File |
|---|---|---|
| overview | spend meter, map, Running now table show the seeded numbers | `features/overview.md` |
| deployments | list rows, Scaled to zero, sort held in the URL | `features/deployments-list.md` |
| playground | reply streams over time, then timing; SSE content type | `features/playground.md` |

Also mapped but not scripted yet: `features/deployment-detail.md`, `features/new-deployment.md`.

## Evidence

Each run writes `.verify-evidence/<timestamp>/` with `evidence.json` (per journey: pass or fail and the observed
values), a full-page screenshot per journey and `<name>-failed.png` on failure. That folder survives `down.sh`.
Proof standards:

- Exercise the real user path: pages, clicks and typing. Do not call the mock's routes to stand in for a UI step.
- Capture the action and the result. The playground samples the reply while it streams and checks the
  response was `text/event-stream`, not just the final text.
- The mock is the only backend, so it is the boundary. Nothing here touches a cloud.
- A change to `api/openapi.yaml` or the mock needs `pnpm --filter @nebula/mock test` too: that suite validates
  every mock response against the contract.

## Cleanup

```
.claude/skills/verify/scripts/down.sh
```

Stops the two process groups `up.sh` recorded in `.verify-run/pids` and deletes `.verify-run/`. It never
matches process names. Run it after a failed attempt too. Evidence stays.

## When a journey fails

1. `doctor.sh`. 2. Open the `-failed.png`. 3. Read `.verify-run/web.log` and `mock.log`. 4. If the page
is right and the expectation is stale, the seed data in `api/mock/src/scenarios/healthy.ts` or the copy
changed: update the journey and the feature file together. Never loosen an assertion to make it pass.
