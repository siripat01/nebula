# Overview

The first page: what is running and what it costs right now.

## Sub-features

- Spend meter: $/h now, four categories, today, month against budget.
- Topology map of the hub and its spokes, with GPUs busy, cost and queue per cluster; a table equivalent.
- Running now: workloads holding GPUs, most expensive first.
- Refreshes every 5 s while the tab is visible.

## How to get to it (user POV)

Open `/`, or click Overview in the sidebar.

## Driving it with Playwright

- `page.getByRole("region", { name: "Spend" })` holds `$4.12`, `per hour right now`, `$61.40 today`.
- `page.getByRole("img", { name: /Hub gke-hub-us-central1, with 2 spokes/ })` is the map. Cluster text such as
  `8 of 12 GPUs busy · $2.67/h`.
- `page.getByRole("button", { name: "Show as table" })` swaps to the table named `Clusters, their GPUs, cost and queue`.
- `page.getByRole("table", { name: "Running now" })`: 4 data rows in healthy, first `qwen-support-lora`.
- End state that proves it: those numbers match `api/mock/src/scenarios/healthy.ts`.

## Gotchas

- `degraded` shows a disconnected spoke; `empty` shows "Nothing is running". The script asserts healthy only.
- The scaled-to-zero deployment is not in Running now: it holds no GPU.
