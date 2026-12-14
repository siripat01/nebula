# 0002. Web UI as a TanStack single-page app

Status: accepted 2026-12-14 (work item 0001). Replaces the earlier proposal "Next.js for the
web UI" in design.md §13.

## Context

The web console is one of three clients of the Nebula API (design.md §5.1). It sits
behind login, needs no SEO, and must hold no logic of its own. Its pages are
dense, live views: tables, a cluster map, metrics and a streaming chat.

## Decision

Build the console as a Vite single-page app with TanStack Router, Query and Table,
shadcn/ui and Tailwind. Deploy it as static files.

## Consequences

- No server to run or secure for the UI; it can be served from a bucket or the API's
  ingress.
- Route loaders prefetch every query a page needs in parallel, so pages avoid
  request waterfalls without server rendering.
- Type-safe route params and search params; filters and tabs live in the URL.
- First paint waits for the JS bundle; mitigated by route code splitting and a
  bundle budget.
- If server rendering is ever needed, TanStack Start is built on the same router,
  so routes carry over.
