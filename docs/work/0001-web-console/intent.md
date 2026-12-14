---
id: 0001
title: Web console on TanStack with an OpenAPI contract and mock API
status: accepted         # draft | accepted | rejected
source: idea             # idea | bug | incident
milestone: M1
created: 2026-12-14
accepted_by: Siripat
accepted_on: 2026-12-14
---

# Web console on TanStack with an OpenAPI contract and mock API

## Problem

Nebula's only UI is `prototype/index.html`: one throwaway HTML file with mock data
in the page. It shows the product's shape but cannot become the real web UI, has no
API contract behind it, and its look was a first pass. The Go API does not exist
yet, so the web UI cannot wait for it without blocking M1.

## Proposed outcome

- A real web console in `web/`, built with the TanStack stack (Router, Query,
  Table; Virtual for long lists), shadcn/ui and Tailwind, with one animation
  library (Motion or GSAP) for purposeful motion.
- An OpenAPI contract in `api/openapi.yaml` that the console is typed against.
  A mock server serves it during development; switching to the Go API in M1 needs
  no UI changes.
- A fresh visual direction, chosen on 2026-12-14 from three prototypes
  (`prototype/directions/`): **B + C**. B's light surfaces, spend meter and
  burn-rate tables, combined with C's dark sidebar and hub-and-spoke map. It uses
  Red Hat Display and Red Hat Text only, and color for clouds and status only.
  Reference: `prototype/directions/hybrid.html`. It becomes the console's design
  tokens and components.
- M1 pages work end to end against mocks: app shell and navigation, Overview, and
  Deployments with the chat playground (design doc §12).
- Observable in a demo: `pnpm dev` opens the console; every M1 page loads from
  the mock API with loading, empty and error states; the playground streams a
  mock reply.

## Affected users and systems

- Users (design doc §3): ML engineer (deployments, playground), platform admin
  (overview, capacity), team lead (overview spend).
- Components (design doc §5.2): Web UI (changes from Next.js to TanStack), API
  server (its contract is written here first; the Go server implements it later).

## Constraints

- The UI has no logic of its own: it is a pure client of the API (design doc
  §5.1, "One API, three clients").
- No cloud resources and no cost: everything runs locally against mocks.
- Accessible: keyboard navigation and WCAG 2.2 AA contrast.
- Replaces "Next.js for the web UI" in `CLAUDE.md`, design doc §5.2 and ADR 002;
  the spec records the change in an ADR.

## Open questions

- TanStack Start or a Vite SPA with TanStack Router? The console sits behind
  login and needs no SEO, which favors a SPA; Start adds SSR and server functions.
- Motion or GSAP, and where motion is allowed (page transitions, live status,
  charts) versus banned (tables, forms)?
- Mock layer: MSW in the browser, or a standalone mock server (for example Prism)
  that the CLI and MCP server can also use before the Go API exists?
- Typed client generation from OpenAPI: which generator, and does it produce
  TanStack Query hooks directly?
- Charting library that fits the chosen direction and the dataviz rules.
- How live data arrives (polling through Query, SSE or WebSocket) for run status
  and playground streaming.
- Dark mode in M1, or light only with dark added later from the same tokens?
- Does the map stay on Overview, or move to a Clusters page only?
