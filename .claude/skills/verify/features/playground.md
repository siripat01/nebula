# Playground

Send a prompt to a Ready deployment and watch the reply stream in.

## Sub-features

- Send, Stop (keeps the partial reply), Ctrl or Cmd with Enter.
- Timing after the reply: time to first token and tokens per second.
- Model output is shown as text, never HTML.

## How to get to it (user POV)

Open a deployment, then the Playground tab: `/deployments/support-bot?tab=playground`.

## Driving it with Playwright

- `page.getByLabel("Prompt").fill(...)`, then `getByRole("button", { name: "Send" }).click()`.
- Reply: `page.getByTestId("reply")`; sample its length while streaming: it must grow over at least 3 samples.
- Finished: `getByRole("status")` containing `Reply finished`; then `Time to first token` and `N tokens/s`.
- Stop: `getByRole("button", { name: "Stop" })`, status `Stopped. The partial reply is kept.`
- Network: `POST .../deployments/support-bot/chat` returns 200 `text/event-stream`.

## Gotchas

- Only a Ready deployment accepts a prompt; others show a note and disable Send.
- Send and Stop are different buttons; focus moves from one to the other.
