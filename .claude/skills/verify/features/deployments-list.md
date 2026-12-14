# Deployments list

## Sub-features

- Sortable columns and Status and Cloud filters, held in the URL (`sort`, `dir`, filters).
- A scaled-to-zero deployment reads "Scaled to zero", not "Ready".
- Rows virtualize above 100.

## How to get to it (user POV)

Click Deployments in the sidebar, or open `/deployments`.

## Driving it with Playwright

- Count: `page.getByRole("status")` reads `2 deployments`.
- Table: `page.getByRole("region", { name: "Deployments list" }).getByRole("table")`.
- Row: `table.getByRole("row", { name: /support-bot/ })` contains `1 of 1–4`, `Ready`, `$0.80/h`.
- Sort: `table.getByRole("button", { name: "Name" }).click()`, then the URL has `sort=`.
- End state: rows and URL match; reload keeps the order.

## Gotchas

- The healthy seed has two deployments. A 500-row list is only in the e2e suite (`web/e2e/deployments.spec.ts`).
