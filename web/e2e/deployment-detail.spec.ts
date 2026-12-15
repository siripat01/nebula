import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, scenario } from "./support/scenario";

const SUMMARY = "/deployments/support-bot?project=support-assistant";
const METRICS = `${SUMMARY}&tab=metrics`;
const CHARTS = ["Time to first token, p95", "Tokens per second", "Requests per second", "Replicas"];

test.describe("healthy", () => {
  test.use(scenario("healthy"));

  test("shows a deployment scaled to zero as such in the header", async ({ page }) => {
    await page.goto("/deployments/nightly-summarizer?project=support-assistant");
    await expect(page.getByRole("heading", { level: 1, name: "nightly-summarizer" })).toBeVisible();
    await expect(page.getByText("Scaled to zero", { exact: true })).toHaveCount(2);
    await expect(
      page.getByRole("region", { name: "Scaling" }).getByText("Ready", { exact: true }),
    ).toHaveCount(1);
  });

  test("opens on the summary", async ({ page }) => {
    await page.goto(SUMMARY);
    await expect(page.getByRole("heading", { level: 1, name: "support-bot" })).toBeVisible();
    await expect(page.getByText("1 of 1 replicas ready")).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Deployment sections" });
    await expect(nav.getByRole("link", { name: "Summary" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("link", { name: "Metrics" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );

    const placement = page.getByRole("region", { name: "Placement and cost" });
    await expect(placement).toContainText("eks-spoke-us-east-1");
    await expect(placement).toContainText("EKS");
    await expect(placement).toContainText("l4-ondemand");
    await expect(placement).toContainText("$0.80/h");
    await expect(
      page.getByText("https://api.nebula.example.com/support-assistant/support-bot/v1"),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Right now" })).toContainText("312 ms");
    await expectNoA11yViolations(page);
  });

  test("shows the live numbers at once and a sparkline under each when the series arrive", async ({
    page,
  }) => {
    await page.goto(SUMMARY);
    const tiles = page.getByRole("region", { name: "Right now" });
    await expect(tiles).toContainText("14 req/s");
    await expect(tiles).toContainText("312 ms");
    await expect(tiles).toContainText("Target 800 ms");
    await expect(tiles).toContainText("41.8 tokens/s");
    await expect(tiles).not.toContainText("Over target");
    await expect(tiles.locator("svg")).toHaveCount(3);
  });

  test("hides a sparkline whose series failed, without an error", async ({ page }) => {
    await page.route("**/metrics?*metric=tokens_per_second*", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({ title: "Service unavailable", status: 503, detail: "Try later." }),
      }),
    );
    await page.goto(SUMMARY);
    const tiles = page.getByRole("region", { name: "Right now" });
    await expect(tiles.locator("svg")).toHaveCount(2);
    await expect(tiles).toContainText("41.8 tokens/s");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a summary URL with an unknown tab shows the summary", async ({ page }) => {
    await page.goto(`${SUMMARY}&tab=bogus`);
    await expect(page.getByRole("region", { name: "Placement and cost" })).toBeVisible();
  });

  test("opens the metrics tab from its URL with four charts that have data", async ({ page }) => {
    await page.goto(METRICS);
    for (const title of CHARTS) {
      const chart = page.getByRole("img", { name: new RegExp(`^${title}, last hour\\. Latest`) });
      await expect(chart).toBeVisible();
      const line = chart.locator("path.recharts-line-curve");
      await expect(line).toHaveCount(1);
      expect((await line.getAttribute("d"))?.length ?? 0).toBeGreaterThan(100);
    }
    await expect(page.getByRole("region", { name: "Time to first token, p95" })).toContainText(
      "SLO 800 ms",
    );
    await expect(page.getByRole("region", { name: "Requests per second" })).toContainText(
      /1\d(\.\d)? req\/s/,
    );
    await expect(
      page
        .getByRole("navigation", { name: "Deployment sections" })
        .getByRole("link", { name: "Metrics" }),
    ).toHaveAttribute("aria-current", "page");
    await expectNoA11yViolations(page);
  });

  test("shows the same numbers as a table", async ({ page }) => {
    await page.goto(METRICS);
    await page.getByText("Show the data as a table").click();
    const table = page.getByRole("table", { name: /Metrics over the last hour/ });
    await expect(table.getByRole("columnheader")).toHaveCount(5);
    await expect(table.getByRole("row")).toHaveCount(61);
    await expectNoA11yViolations(page);
  });

  test("shows a value when the pointer is over a chart", async ({ page }) => {
    await page.goto(METRICS);
    const chart = page.getByRole("img", { name: /^Requests per second, last hour/ });
    const box = await chart.boundingBox();
    if (!box) throw new Error("chart has no box");
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await expect(
      page.locator(".recharts-tooltip-wrapper").getByText(/^\d+(\.\d)? req\/s$/),
    ).toBeVisible();
  });

  test("loads the charts only when Metrics is opened", async ({ page }) => {
    const chartCode: string[] = [];
    page.on("request", (r) => {
      if (/recharts/.test(r.url())) chartCode.push(r.url());
    });
    await page.goto(SUMMARY);
    await expect(page.getByRole("region", { name: "Placement and cost" })).toBeVisible();
    expect(chartCode).toEqual([]);

    await page.getByRole("link", { name: "Metrics" }).click();
    await expect(page).toHaveURL(/tab=metrics/);
    await expect(page.getByRole("img", { name: /^Replicas, last hour/ })).toBeVisible();
    expect(chartCode.length).toBeGreaterThan(0);

    await page.getByRole("link", { name: "Summary" }).click();
    await expect(page.getByRole("region", { name: "Placement and cost" })).toBeVisible();
  });

  test("says when a deployment does not exist and offers the way back", async ({ page }) => {
    await page.goto("/deployments/nope?project=support-assistant");
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "Not found" })).toBeVisible();
    await expect(alert).toContainText("nope");
    await page.getByRole("link", { name: "Back to deployments" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Deployments" })).toBeVisible();
  });
});

test.describe("endpoint examples", () => {
  test.use({ ...scenario("healthy"), permissions: ["clipboard-read", "clipboard-write"] });
  const ENDPOINT = "https://api.nebula.example.com/support-assistant/support-bot/v1";

  test("switch between curl and Python with the arrow keys", async ({ page }) => {
    await page.goto(SUMMARY);
    const tabs = page.getByRole("tablist", { name: "Endpoint examples" });
    const curl = tabs.getByRole("tab", { name: "curl" });
    await expect(curl).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText(`curl ${ENDPOINT}/chat/completions`);

    await curl.focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "Python" })).toBeFocused();
    await expect(tabs.getByRole("tab", { name: "Python" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tabpanel")).toContainText(`base_url="${ENDPOINT}"`);
    await expect(page.getByRole("tabpanel")).toContainText('model="models/qwen3-8b-support"');
    await expectNoA11yViolations(page);
  });

  test("Copy puts the example, endpoint included, on the clipboard and announces it", async ({
    page,
  }) => {
    await page.goto(SUMMARY);
    await expect(page.getByRole("status")).toHaveText("");
    await page.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByRole("status")).toHaveText("Copied");
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toContain(`curl ${ENDPOINT}/chat/completions`);
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  });
});

test.describe("degraded", () => {
  test.use(scenario("degraded"));

  test("marks a time to first token over its target with the warn tone", async ({ page }) => {
    // No scenario seeds a deployment over its SLO, so the API reply is edited in the browser.
    await page.route("**/deployments/support-bot", async (route) => {
      const response = await route.fetch();
      const deployment = await response.json();
      deployment.metrics.ttftP95Ms = 1200;
      await route.fulfill({ response, json: deployment });
    });
    await page.goto(SUMMARY);
    const tiles = page.getByRole("region", { name: "Right now" });
    await expect(tiles).toContainText("Over target");
    await expect(tiles.getByText("1200")).toHaveCSS("color", "rgb(154, 98, 18)");
  });

  test("shows a failed deployment's message and still draws its charts", async ({ page }) => {
    await page.goto(METRICS);
    await expect(page.getByText("Spoke eks-spoke-us-east-1 is disconnected")).toBeVisible();
    await expect(page.getByText("Failed", { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: /^Replicas, last hour/ })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("errors", () => {
  test.use(scenario("errors"));

  test("shows the problem and a retry action", async ({ page }) => {
    await page.goto(METRICS);
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "Service unavailable" })).toBeVisible();
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
