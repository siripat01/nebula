# Keyboard pass

Verdict: every page is operable with the keyboard alone, in reading order, with a visible focus ring on
each stop. One defect found and fixed: focus fell to the page when Send turned into Stop.

The pass is automated so it reruns: `web/e2e/keyboard.spec.ts` (3 tests, passing). It presses Tab and asserts
the role and accessible name of each stop, so a reordered or lost control fails the build.

## Tab order

| Page | Order of Tab stops |
|---|---|
| Every page, shell | Skip to content, Overview, Deployments, Project select |
| Overview | shell, New deployment, Show as table (Enter swaps to the table; focus stays on the toggle, now "Show as map") |
| Deployments list | shell, New deployment, Status filter, Cloud filter, list region (scrollable), sort buttons Name to Burn rate, one link per row |
| Deployment detail | shell, Deployments breadcrumb, Summary, Metrics, Playground tab links |
| Metrics tab | shell, breadcrumb, tabs, one stop per chart (focus ring visible), "Show the data as a table" |
| Playground | shell, breadcrumb, tabs, Prompt, Send |
| New deployment | shell, Name, Model, Tier, GPU pool, Minimum replicas, Maximum replicas, Time to first token target, Preview placement, then Create deployment once a preview exists |

## Flow tested end to end

Overview, then Deployments (Enter on the sidebar link), sort by Name (Enter), open support-bot (Enter),
tab to the Playground tab (Enter), Prompt, Send (Enter), Stop (Enter, "Stopped. The partial reply is
kept."), then Deployments, New deployment, fill Name, Tab through the fields, Enter previews, Tab reaches
Create deployment. No keyboard trap; Skip to content moves focus into `main`.

## Found and fixed

- Send and Stop are different elements, so activating Send dropped focus to `<body>` and again when the reply
  ended (WCAG 2.4.3). The new button now takes focus when the old one had it. The spec asserts both swaps.
