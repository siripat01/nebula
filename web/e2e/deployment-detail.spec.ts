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
    // The status message and the pill both say it; neither says Ready.
    await expect(page.getByText("Scaled to zero", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Ready", { exact: true }).filter({ visible: true })).toHaveCount(1); // the Scaling panel row label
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

test.describe("degraded", () => {
  test.use(scenario("degraded"));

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
