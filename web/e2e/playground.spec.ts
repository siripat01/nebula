import { expect, type Page, test } from "@playwright/test";
import { READY_AFTER_MS } from "../../api/mock/src/routes/deployments";
import { LIVE_POLL_MS } from "../src/api/poll";
import { expectNoA11yViolations, scenario } from "./support/scenario";

// The mock marks a new deployment Ready after READY_AFTER_MS. The page notices on its next poll,
// and one more poll covers scheduling jitter.
const READY_TIMEOUT_MS = READY_AFTER_MS + 2 * LIVE_POLL_MS;

const PLAYGROUND = "/deployments/support-bot?project=support-assistant&tab=playground";

const reply = (page: Page) => page.getByTestId("reply");
const send = (page: Page) => page.getByRole("button", { name: "Send" });
const notice = (page: Page) =>
  page
    .getByRole("status")
    .filter({ has: page.getByRole("heading", { name: "Playground unavailable" }) });

function countGrowthFrames(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let length = 0;
        let frames = 0;
        const deadline = performance.now() + 8_000;
        const tick = () => {
          const text = document.querySelector('[data-testid="reply"]')?.textContent ?? "";
          if (text.length > length) frames++;
          length = text.length;
          const finished = document.body.textContent?.includes("Reply finished");
          if (finished || performance.now() > deadline) resolve(frames);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

test.describe("healthy", () => {
  test.use(scenario("healthy"));

  test("starts empty with a prompt ready to send", async ({ page }) => {
    await page.goto(PLAYGROUND);
    await expect(page.getByLabel("Prompt")).not.toHaveValue("");
    await expect(send(page)).toBeEnabled();
    await expect(page.getByText("The reply appears here as it is written.")).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("streams the reply over many frames and then shows the timing", async ({ page }) => {
    await page.goto(PLAYGROUND);
    await page.getByLabel("Prompt").fill("Say hello to the console.");
    await send(page).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();

    const frames = await countGrowthFrames(page);
    expect(frames).toBeGreaterThanOrEqual(3);

    await expect(page.getByRole("status").filter({ hasText: "Reply finished" })).toBeVisible();
    await expect(reply(page)).toContainText('You asked: "Say hello to the console."');
    await expect(page.getByText("Time to first token")).toBeVisible();
    await expect(page.getByText(/^\d+ ms$/)).toBeVisible();
    await expect(page.getByText(/^\d+(\.\d)? tokens\/s$/)).toBeVisible();
    await expect(page.getByText(/^\d+ tokens$/)).toBeVisible();
    await expect(send(page)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("Stop ends the reply and keeps what had arrived", async ({ page }) => {
    await page.goto(PLAYGROUND);
    await send(page).click();
    await expect(reply(page)).toContainText(/\S/);
    await page.getByRole("button", { name: "Stop" }).click();

    await expect(page.getByRole("status")).toHaveText("Stopped. The partial reply is kept.");
    await expect(send(page)).toBeVisible();
    const kept = await reply(page).textContent();
    expect(kept?.length ?? 0).toBeGreaterThan(0);

    await page.waitForTimeout(600);
    expect(await reply(page).textContent()).toBe(kept);
    await expect(page.getByText("Time to first token")).toHaveCount(0);
  });

  test("can send again after a reply", async ({ page }) => {
    await page.goto(PLAYGROUND);
    await send(page).click();
    await expect(page.getByRole("status").filter({ hasText: "Reply finished" })).toBeVisible();
    await page.getByLabel("Prompt").fill("Second question");
    await page.getByLabel("Prompt").press("Control+Enter");
    await expect(reply(page)).toContainText('You asked: "Second question"');
    await expect(page.getByRole("status").filter({ hasText: "Reply finished" })).toBeVisible();
  });

  test("shows model output as text, never as HTML", async ({ page }) => {
    const payload = "<img src=x onerror=alert(1)>";
    let dialogs = 0;
    page.on("dialog", (dialog) => {
      dialogs++;
      void dialog.dismiss();
    });
    await page.route("**/deployments/support-bot/chat", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body:
          `event: delta\ndata: ${JSON.stringify({ text: payload })}\n\n` +
          `event: done\ndata: ${JSON.stringify({ ttftMs: 5, tokensPerSecond: 9, outputTokens: 1 })}\n\n`,
      }),
    );
    await page.goto(PLAYGROUND);
    await send(page).click();
    await expect(page.getByText(payload, { exact: true })).toBeVisible();
    await expect(reply(page).locator("img")).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(dialogs).toBe(0);
  });

  test("shows the problem when the server refuses, and retries", async ({ page }) => {
    let calls = 0;
    await page.route("**/deployments/support-bot/chat", (route) => {
      calls++;
      return route.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "about:blank",
          title: "Service unavailable",
          status: 503,
          detail: "No replica can take the request.",
        }),
      });
    });
    await page.goto(PLAYGROUND);
    await send(page).click();
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "Service unavailable" })).toBeVisible();
    await expect(alert).toContainText("No replica can take the request.");
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => calls).toBe(2);
    await expectNoA11yViolations(page);
  });

  test("reports a reply that is cut off before it finishes", async ({ page }) => {
    await page.route("**/deployments/support-bot/chat", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: 'event: delta\ndata: {"text":"Half a rep"}\n\n',
      }),
    );
    await page.goto(PLAYGROUND);
    await send(page).click();
    await expect(page.getByRole("alert")).toContainText(
      "The connection closed before the reply finished.",
    );
    await expect(reply(page)).toHaveText("Half a rep");
  });
});

test.describe("a deployment that is not Ready", () => {
  test.use(scenario("healthy", "playground-pending"));

  test("is disabled with the reason until the deployment is Ready", async ({ page }) => {
    const created = await page.request.post("/api/v1/projects/support-assistant/deployments", {
      data: {
        name: "fresh-model",
        model: "models/llama-3.1-8b-instruct",
        runtime: "vllm",
        tier: "interactive",
        pool: "l4-ondemand",
        replicas: { min: 1, max: 2 },
        slo: { ttftP95Ms: 800 },
      },
    });
    expect(created.status()).toBe(201);

    await page.goto("/deployments/fresh-model?project=support-assistant&tab=playground");
    await expect(notice(page)).toContainText("fresh-model is pending: Waiting for replicas");
    await expect(page.getByLabel("Prompt")).toBeDisabled();
    await expect(send(page)).toBeDisabled();
    await expectNoA11yViolations(page);

    await expect(send(page)).toBeEnabled({ timeout: READY_TIMEOUT_MS });
    await expect(notice(page)).toHaveCount(0);
  });
});

test.describe("degraded", () => {
  test.use(scenario("degraded"));

  test("tells you a failed deployment cannot be used", async ({ page }) => {
    await page.goto(PLAYGROUND);
    await expect(notice(page)).toContainText("support-bot is failed");
    await expect(send(page)).toBeDisabled();
  });
});
