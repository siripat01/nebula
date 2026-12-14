# Deployment detail

Not scripted yet.

## Sub-features

Summary, Metrics (four charts, lazy loaded) and Playground tabs, selected by `?tab=`.

## How to get to it (user POV)

Click a deployment name in the list, or open `/deployments/support-bot`.

## Driving it with Playwright

- Heading: `getByRole("heading", { level: 1, name: "support-bot" })`.
- Tabs: `getByRole("navigation", { name: "Deployment sections" })` links Summary, Metrics, Playground; the current one has `aria-current="page"`.
- Charts: `getByRole("img", { name: /Time to first token, p95/ })`. Data as a table: `Show the data as a table`.

## Gotchas

- Unknown names show a "Not found" alert with a way back.
