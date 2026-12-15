---
id: 0003
status: accepted           # draft | accepted | rejected
intent: ./intent.md
adrs: [../../adr/0017-own-console-components.md]
accepted_by: Siripat
accepted_on: 2026-12-15
---

# Spec: Console component set, built in-house from the gallery picks

## Summary

Ten components join `web/src/components/`, each built on Radix, our tokens and
`motion`, and each replaces something hand-written on a page that exists today:
panel, alert, status, empty state, stat tile, number field, code block, toast,
segmented filter and command palette. The timeline, audit table, stepper and
approval card stay as designs in the gallery until their pages exist. No API or
contract change.

## Requirements

**Functional**

1. **Panel.** Every bordered card on a page (12 places today, listed in Design)
   is a `Panel`. A panel with a title is a `<section>` labelled by its heading.
2. **Alert.** `ProblemState` and the playground's notice are built on `Alert`.
   Tones `info`, `warn`, `bad`. Only `bad` is tinted; the others have a quiet
   left rule. `bad` uses `role="alert"`, the others `role="status"`.
3. **Status.** `StatusPill` is replaced by `Status`: a dot and a label. Phases
   that are still changing (`Pending`, `Scaling`) show a pulsing ring, and the
   ring is still under `prefers-reduced-motion: reduce`. The label carries the
   meaning; colour is never the only cue.
4. **Empty state.** `EmptyState` gains an optional icon in a tile. Its title,
   description and action stay.
5. **Stat tile.** The deployment Summary tab's "Right now" panel becomes three
   tiles: requests per second, time to first token p95, tokens per second. Each
   shows its current value and a sparkline of the same series the Metrics tab
   plots. The TTFT tile has a bar against its SLO target, with `warn` tone when
   over. The tiles render their values at once; sparklines appear when their
   series load, and a failed series hides its sparkline without an error.
6. **Number field.** Minimum and maximum replicas in the new-deployment form use
   `NumberField`: an input with − and + buttons. Arrow keys step by 1; the
   buttons are disabled at the bounds (min 0 for minimum, 1 for maximum); the
   value is still validated by the existing schema. After a placement preview,
   the maximum field shows "Up to $X/h at N replicas" from the preview's
   `usdPerHour`, marked stale with the preview.
7. **Code block.** The Summary tab shows the endpoint in a `CodeBlock` with two
   tabs, `curl` and `Python` (OpenAI SDK), each filled with the deployment's
   endpoint and model, and a Copy button. Copy announces "Copied" through a
   live region. A `CLI` tab waits for the CLI.
8. **Toast.** A toast region lives in the app shell. Creating a deployment shows
   "Deployment <name> created" on the deployment page after the redirect.
   Toasts are announced politely, pause on hover and focus, close with Escape,
   and go after 5 s.
9. **Segmented filter.** The Deployments page's Status and Cloud selects become
   segmented controls (radio groups) with counts. Counts are faceted: the
   status counts respect the chosen cloud and the reverse. URL search params
   stay the source of truth; links and the back button behave as today.
10. **Command palette.** ⌘K (Ctrl+K elsewhere) and a button in the sidebar open
    a dialog to jump to pages (Overview, Deployments, New deployment), to the
    current project's deployments, and to switch projects. Typing filters;
    arrows move; Enter goes; Escape closes and focus returns. Its code loads on
    first open, not with Overview.

**Non-functional**

- Overview initial JS stays at or under 180 KB gzip (162.85 KB before this item); the
  palette and code block are not in that chunk.
- No new dependencies. Monospace text uses the system stack, not a new font.
- WCAG 2.2 AA: contrast from our tokens (checked by axe), visible focus,
  keyboard operation for every control, 24×24 px minimum targets.
- Existing e2e, keyboard and WCAG suites pass after their selectors are moved
  to the new controls; no test is deleted to make the suite pass.

## Design

### Components and their props

```ts
// panel.tsx
// A titled panel is a <section aria-labelledby>; an untitled one is a <div>,
// or a <section> when given an aria-label. Invalid mixes do not compile.
type PanelProps = Omit<ComponentProps<"div">, "title"> & { footer?: ReactNode } & (
  | { title: string; headingLevel?: 2 | 3; meta?: ReactNode; actions?: ReactNode }
  | { title?: undefined; "aria-label"?: string }
);

// alert.tsx
type AlertTone = "info" | "warn" | "bad";
interface AlertProps {
  tone: AlertTone; title: string; headingLevel?: 2 | 3; // 3 inside a titled panel
  children?: ReactNode; action?: ReactNode;
}

// status.tsx  (replaces status-pill.tsx)
interface StatusProps { phase: DisplayPhase; children?: ReactNode }
// registries.ts: phaseTone becomes phaseDisplay and gains `changing: boolean`
// (true for Pending, Scaling)

// empty-state.tsx
interface EmptyStateProps { title: string; description?: string; action?: ReactNode; icon?: LucideIcon }

// stat-tile.tsx
interface StatTileProps {
  label: string;
  value: string;             // already formatted, tabular numbers
  unit?: string;
  series?: readonly number[];// sparkline; omitted while loading or on error
  target?: { value: number; current: number; label: string }; // SLO bar, warn when over
}
// sparkline.tsx: an inline SVG path, aria-hidden. No chart library.

// number-field.tsx
interface NumberFieldProps extends Omit<ComponentProps<"input">, "type" | "onChange"> {
  value: number; onValueChange(next: number): void;
  min?: number; max?: number; step?: number;
  decrementLabel: string; incrementLabel: string; // "Fewer minimum replicas"
}

// code-block.tsx
interface CodeBlockProps { label: string; tabs: readonly [CodeTab, ...CodeTab[]] }
// Code is built with quoting: the curl body is JSON.stringify'd and shell-quoted,
// the Python model is a string literal. A failed copy announces "Copy failed".

// toast.tsx: <Toaster/> in AppShell, and toast({ title, description? })
// filters: segmented.tsx
interface SegmentedProps<T extends string> {
  label: string; value: T | undefined;
  options: { value: T | undefined; label: string; count?: number }[];
  onValueChange(next: T | undefined): void;
}
// command-palette.tsx (lazy) and command-palette-trigger.tsx (eager, ⌘K listener)
```

Built on: Radix `Tabs` (code block), `Toast`, `RadioGroup` (segmented),
`Dialog` (palette). The palette's list is our own combobox:
`role="combobox"` input with `aria-activedescendant` over a `role="listbox"`.

### Where each one is used

| Component | Replaces |
|---|---|
| Panel | `summary-tab.tsx` Panel; `overview-page.tsx` Running now; `topology-map.tsx`; `spend-meter.tsx`; `deployments-page.tsx` list; `metrics-panel.tsx` (2); `playground.tsx` (2); `new-deployment-form.tsx` (2); `problem-state.tsx` via Alert |
| Alert | `problem-state.tsx`; the playground notice (`bg-warn-bg` div) |
| Status | `StatusPill` in `deployments-table.tsx`, `running-table.tsx`, `deployment-page.tsx` |
| Empty state | its three current uses, with icons |
| Stat tile | Summary tab "Right now" panel |
| Number field | Min and max replicas in `new-deployment-form.tsx` |
| Code block | Summary tab endpoint row |
| Toast | Create success in `new-deployment-form.tsx` |
| Segmented | Status and Cloud selects in `deployments-page.tsx` |
| Command palette | New, in `AppShell` and `sidebar-nav.tsx` |

### Flow notes

- **Stat tiles** reuse `metricQuery` with `useQuery`, not suspense, so the
  Summary tab never waits on metrics. The query keys match the Metrics tab's,
  so switching tabs hits the cache.
- **Number field** connects to react-hook-form through `Controller`; the
  schema in `form-schema.ts` stays the validator.
- **Toast** carries across the redirect by being called before `navigate`; the
  region lives above the router outlet.
- **Palette** reads `projectsQuery` and `deploymentsQuery(project)` from the
  query cache (fetching if missing) and navigates with the router, keeping the
  `project` search param.

### What stays in the gallery

Timeline (A), audit table (B), stepper and approval card. The gallery stays in
`prototype/components/` as their reference and is deleted when the last of
them is built. The audit table waits for 0002's request-log read endpoint
rather than adding a contract endpoint here.

## Alternatives considered

| Option | Why not |
|---|---|
| Adopt ReUI or another registry | Spike numbers in ADR 0017: +26% JS, 11.5k lines, 9 e2e failures |
| Build all 13 now, including timeline, stepper, approval | No page uses them yet; they would drift before M4 and M5 |
| `cmdk` for the palette | A new dependency for one dialog; the combobox pattern is about 150 lines |
| Recharts for sparklines | Already shipped, but pulls Recharts into the Summary tab chunk for three lines |
| Native `<select>` filters, restyled | Hides counts until opened; segmented shows the spread at a glance |
| Red Hat Mono for code | A new font package and download for a few lines of code |

## Risks

- **E2E churn.** Selectors move from `selectOption` to radios. Mitigation: move
  them in the same commit as the control, and keep each test's assertion.
- **Budget.** Toast and Panel load with Overview. Mitigation: measure `pnpm
  size` after each step; the palette and code block are lazy.
- **Keyboard traps.** The palette and toasts take focus. Mitigation: keyboard
  e2e for open, move, select, Escape and focus return.
- **Motion.** The pulsing ring must stop under reduced motion; a unit test
  checks that the ring stays and its animation is off.
- **Copied code.** The examples carry the model name, which is free text. It
  is quoted for the shell and for Python, so a crafted name cannot become a
  command in someone's terminal; a unit test uses hostile names.
- No cost or cloud impact: UI only, against the mock.

## Verification approach

| Requirement | Surface | Passes when |
|---|---|---|
| 1–4 | Vitest + axe (`components.test.tsx`, `accessibility.test.tsx`) | Each renders its roles and labels; axe finds nothing |
| 5 | Vitest + e2e `deployment-detail.spec.ts` | Values show before series; sparkline shows after; over-SLO tile has warn tone |
| 6 | Vitest + e2e `new-deployment.spec.ts` | Buttons and arrows step and stop at bounds; cost line after preview |
| 7 | e2e | Tabs switch with arrows; Copy writes the endpoint and announces "Copied" |
| 8 | e2e `new-deployment.spec.ts` | Toast after create, announced, gone by Escape |
| 9 | e2e `deployments.spec.ts` | Filters by radio; counts faceted; URL and back button as before |
| 10 | e2e `keyboard.spec.ts` | ⌘K opens; type, arrow, Enter navigates; Escape returns focus |
| Budget | `pnpm build && pnpm size` | Overview ≤ 180 KB gzip |
| All | `/verify` skill in Chromium, `healthy`, `empty`, `degraded` scenarios | Screenshots match the gallery picks |
