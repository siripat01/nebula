---
id: 0003
status: built              # draft | accepted | rejected | built | shipped
spec: ./spec.md
accepted_by: Siripat
accepted_on: 2026-12-15
pr: https://github.com/siripat01/nebula/pull/2
---

# Plan: Console component set, built in-house from the gallery picks

Branch `work/0003-console-components`, in its own worktree, away from the 0002
Go branch. Claude writes the code. Every step ends green on `pnpm lint
typecheck test` plus the check named, and is one commit.

## Files that change

New in `web/src/components/`:

- `panel.tsx`, `alert.tsx`, `status.tsx`, `stat-tile.tsx`, `sparkline.tsx`,
  `number-field.tsx`, `code-block.tsx`, `toast.tsx`, `segmented.tsx`,
  `command-palette.tsx` (lazy), `command-palette-trigger.tsx`.

Changed:

- `web/src/components/status-pill.tsx`: deleted once `Status` has all callers.
- `web/src/components/empty-state.tsx`: optional icon tile.
- `web/src/components/problem-state.tsx`: built on `Alert`.
- `web/src/components/app-shell.tsx`: `Toaster`, palette trigger and ⌘K.
- `web/src/components/sidebar-nav.tsx`: "Search ⌘K" button.
- `web/src/components/components.test.tsx`, `accessibility.test.tsx`: tests for
  each component.
- `web/src/lib/registries.ts`: `phaseTone` gains `changing`.
- `web/src/features/overview/{overview-page,spend-meter,topology-map,running-table}.tsx`:
  Panel, Status, EmptyState icon.
- `web/src/features/deployments/{deployments-page,deployments-table,deployment-page,summary-tab,metrics-panel}.tsx`:
  Panel, Status, Segmented, StatTile, CodeBlock.
- `web/src/features/deployments/playground/playground.tsx`: Panel, Alert.
- `web/src/features/deployments/new/new-deployment-form.tsx`: Panel,
  NumberField, toast on create.
- `web/e2e/{deployments,deployment-detail,new-deployment,keyboard,overview,playground}.spec.ts`:
  selectors moved to the new controls, new cases for each requirement.
  (Built: `overview` pins its clock with `page.clock`; `playground` follows the
  notice's move to Alert. `wcag-structure` needed no change.)
- `web/src/lib/registries.test.ts`, `web/src/features/overview/running-table.test.tsx`,
  `web/src/features/deployments/search.ts` and its test: `phaseDisplay` and
  `changing`, Status in the running table, and a pure `facet()` for the filters.
- `web/src/lib/utils.ts`: one class for controls on ink.
- `docs/work/README.md`, this plan: status.

Not changed: `api/openapi.yaml`, `api/mock/`, `web/package.json` dependencies.

## Order of work

1. **Baseline.** `corepack pnpm i`, `pnpm gen`, then `pnpm lint typecheck test`,
   `pnpm e2e`, `pnpm build && pnpm size` → check: all green; record the
   Overview size (expected 162.85 KB).
2. **Panel** and its 12 call sites → check: unit test for section labelling;
   `pnpm e2e` unchanged and green (pure refactor).
3. **Alert**, then `ProblemState` and the playground notice on it → check:
   unit tests for roles per tone; `NEBULA_MOCK_SCENARIO=errors` e2e green.
4. **Status** with `changing` in the registry; replace `StatusPill` in 3 places;
   delete `status-pill.tsx` → check: unit tests for label, ring and reduced
   motion; deployments and overview e2e green.
5. **Empty state icon** in its 3 uses → check: axe unit test; `empty`
   scenario e2e green.
6. **Segmented filter** on Deployments; move the e2e selectors from
   `selectOption` to radios in the same commit → check: new e2e cases for
   faceted counts, URL params and back button; keyboard arrows move the choice.
7. **Sparkline + StatTile** on the Summary tab with non-suspense metric
   queries → check: unit test for values before series and hidden sparkline on
   error; e2e: over-SLO tile has the warn tone in the `degraded` scenario.
8. **CodeBlock** on the Summary tab → check: e2e tabs switch with arrows; Copy
   puts the endpoint on the clipboard (Playwright clipboard permission) and
   "Copied" is announced.
9. **NumberField** for min and max replicas via `Controller` → check: unit
   test for buttons, arrow keys and bounds; e2e create flow green; cost line
   shows after preview and is marked stale after a change.
10. **Toast** region in the shell; toast on create → check: e2e sees the toast
    on the deployment page with `role="status"`; Escape closes it.
11. **Command palette**, lazy, with ⌘K/Ctrl+K and the sidebar button → check:
    keyboard e2e (open, filter, arrow, Enter navigates, Escape returns focus);
    `pnpm build` shows the palette in its own chunk.
12. **Prove.** `pnpm build && pnpm size` (≤ 180 KB), full `pnpm e2e`,
    `/verify` in `healthy`, `empty` and `degraded`, screenshots compared with
    the gallery picks.
13. **Review and PR.** `/deslop`, `pstack:no-comments`, `pstack:thermos` with
    `REVIEW.md`; `pstack:make-pr-easy-to-review`; set `status: built`.

## Risks

- **Panel refactor changes spacing.** Twelve sites have slightly different
  padding today. Fallback: `padding="flush"` plus a class prop for the few that
  differ; compare `/verify` screenshots before and after step 2.
- **Radix RadioGroup with counts reads oddly to screen readers.** Fallback:
  count goes in the accessible name ("Ready, 4"), checked in the axe and
  keyboard tests.
- **Clipboard in headless Chromium.** Fallback: grant `clipboard-read` and
  `clipboard-write` in the spec's context; if still blocked, assert the
  announcement and stub `navigator.clipboard` in that test only.
- **Budget.** If Toast pushes Overview past 180 KB, the Toaster loads lazily on
  first toast.
- **Merge with 0002.** Both branches edit `docs/work/README.md`. Fallback: one
  line conflict, resolved at merge.

## Proof

| Requirement | Surface | Passes when |
|---|---|---|
| R1 Panel | Vitest; e2e full suite | Titled panels are labelled sections; all existing e2e pass |
| R2 Alert | Vitest; e2e `errors` scenario | `bad` is `role="alert"` and tinted, others `role="status"`; problem pages show title, detail, Try again |
| R3 Status | Vitest; e2e deployments | Label shown for every phase; ring only for Pending and Scaling; ring still (not animated) under reduced motion |
| R4 Empty state | Vitest + axe; e2e `empty` | Icon is `aria-hidden`; title and action unchanged |
| R5 Stat tile | Vitest; e2e deployment-detail `degraded` | Values before series; sparkline after; TTFT over target has warn tone |
| R6 Number field | Vitest; e2e new-deployment | − at 0 disabled for minimum, + and ArrowUp step; cost line after preview, stale after change |
| R7 Code block | e2e deployment-detail | Arrow keys switch tabs; clipboard holds the endpoint; "Copied" announced; a hostile model name stays quoted |
| R8 Toast | e2e new-deployment | "Deployment <name> created" in a `role="status"` region; Escape closes |
| R9 Segmented | e2e deployments | Choosing EKS shows only EKS rows and status counts for EKS; URL has `cloud=aws`; filter changes replace history, so Back leaves the page as before |
| R10 Palette | e2e keyboard | ⌘K opens; typing "qwen" + Enter lands on `support-bot` (model `qwen3-8b-support`); Escape returns focus to the control that opened it |
| Budget | `pnpm build && pnpm size` | Overview initial JS ≤ 180 KB gzip; palette in its own chunk |
| Look | `/verify` | Screenshots in three scenarios match the gallery picks |
