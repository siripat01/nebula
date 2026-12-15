# 0017. Our own console components, not a component registry

Status: accepted 2026-12-15 (work item 0003).

## Context

The console needs more parts than it has: alerts, panels, stat tiles, a code
block, a number field, toasts, segmented filters and a command palette, and later
a timeline, a stepper and an approval card. shadcn-style registries such as ReUI
copy their source into the repo. A spike on 2026-12-14 ported the deployments
table to ReUI's data grid:

- about 11.5k lines in 19 files, plus Base UI and four dnd-kit packages;
- the Deployments chunk grew from about 21 KB to about 80 KB gzip, and total JS
  by 26%;
- one file failed our strict TypeScript settings;
- 9 of 27 end-to-end tests failed (labels, virtualization, sorting).

## Decision

We write the components ourselves in `web/src/components/`, on the Radix
primitives (`radix-ui`), Tailwind tokens and `motion` that the console already
ships. Registries and galleries are used for ideas only; no registry code is
copied in. The look of each component was chosen in a gallery drawn in our
tokens (`prototype/components/index.html`).

## Consequences

- Each component is small, typed to our domain (phases, clouds, problems) and
  covered by our tests, axe checks and the 180 KB Overview budget.
- We own accessibility details that a library would otherwise provide (focus,
  roving keys, live regions), so each component needs keyboard tests.
- Big widgets (a full data grid, rich charts) would cost a lot to write. If one
  is ever needed, it gets its own decision instead of a quiet vendoring.
