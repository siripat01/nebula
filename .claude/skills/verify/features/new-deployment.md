# New deployment

Not scripted yet. It writes to the mock's in-memory store, so restart (`down.sh`, `up.sh`) to reset it.

## Sub-features

Form (name, model, tier, GPU pool, replicas, TTFT target), Preview placement (dry run) and Create.

## How to get to it (user POV)

Click New deployment on Overview or Deployments, or open `/deployments/new`.

## Driving it with Playwright

- `getByLabel("Name", { exact: true }).fill("faq-bot")`, then `getByRole("button", { name: "Preview placement" })`.
- `getByRole("region", { name: "Placement" })` shows `gke-spoke-us-central1` and `$0.71/h`.
- `Create deployment` appears only after a preview; after it, the list shows the new row.

## Gotchas

- Duplicate names return a 409 problem shown inline.
