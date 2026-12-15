---
id: 0003
title: Console component set, built in-house from the gallery picks
status: accepted           # draft | accepted | rejected
source: idea             # idea | bug | incident
milestone: M1
created: 2026-12-15
accepted_by: Siripat
accepted_on: 2026-12-15
---

# Console component set, built in-house from the gallery picks

## Problem

The console (0001) has a handful of components (status pill, empty state, page
header, data table), and each page writes its own borders, alerts and number
inputs. Later milestones need parts the console doesn't have yet: a timeline and
audit log (0002, M5), an approval card (M5), a stepper (M4) and a way to jump
around (command palette). We tried ReUI (spike, 2026-12-14). Its data grid
added about 11.5k lines and 26% more JavaScript, and it broke 9 of 27 e2e tests,
so we are not adopting it. A gallery of 13 candidates, drawn in our tokens
(`prototype/components/index.html`), chose a look for each.

## Proposed outcome

Our own components in `web/src/components/`, built on the Radix primitives and
tokens we already ship. No registry code is copied in. Picks from the gallery:

| Component | Pick | First place it is used |
|---|---|---|
| Alert | B, quiet left rule; tinted only for `bad` | Problem and degraded states on Overview and Deployments |
| Status | B, dot and label; ring while the state is changing | Deployments table, detail header |
| Stat tile | A, sparkline and SLO bar | Overview numbers |
| Panel | A, header rule and footer | Every page that hand-writes card borders today |
| Empty state | A, icon tile | Replaces the current `empty-state.tsx` |
| Number field | A, −/+ steppers with a live cost line | Min and max replicas in the new-deployment form |
| Code block | B, ink, with copy and curl/Python/CLI tabs | Endpoint on the deployment summary tab |
| Toast | B, ink | Create and delete results |
| Filters | B, segmented with counts | Deployments list phase filter |
| Command palette | ⌘K over projects, deployments and pages | Global |
| Timeline / audit log | Timeline A for one resource, audit table B | Built when 0002's request log has a read endpoint |
| Stepper | A, horizontal lifecycle | Built with TrainingRuns (M4) |
| Approval request | Single request with a cost box | Built with agents (M5) |

Observable when done: the console looks and behaves as in the gallery on the
Overview, Deployments and new-deployment pages. Every component works from the
keyboard, passes the axe checks, and has tests, and Overview stays inside the
180 KB gzip budget.

## Affected users and systems

- Users (design doc §3): ML engineer (deployments, playground), platform admin
  (Overview numbers, later the audit log), team lead (cost on stat tiles).
- Components (design doc §5.2): Web UI only. No API or contract change.

## Constraints

- Claude writes the UI code. The guided-build rule (the user writes the code)
  applies to the Go work in 0002 only.
- No new runtime dependencies beyond what `web/package.json` already has
  (radix-ui, motion, TanStack). Overview stays at or under 180 KB gzip.
- WCAG 2.2 AA, `prefers-reduced-motion` honoured, keyboard first.
- Kept off the 0002 branch and the user's uncommitted Go work. This item has its
  own branch, `work/0003-console-components`.
- No component without a consumer: each is built when a page uses it. Timeline,
  stepper and approval are designed now and built with their pages.

## Open questions

- Does the command palette ship in this item, or wait until there are more pages
  to jump to? The proposal is to ship it now, since it uses data we already load.
- Should the audit table (timeline B) wait for 0002's read endpoint, or be built
  against the mock now with a contract addition?
- Does the gallery stay in `prototype/components/` as a living reference, or is
  it deleted once the components land (as `prototype/` is throwaway)?
