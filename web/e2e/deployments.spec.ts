import { expect, type Page, test } from "@playwright/test";
import type { Deployment } from "../src/api/gen/types.gen";
import { expectNoA11yViolations, scenario } from "./support/scenario";

const LIST = "/deployments?project=support-assistant";

const rowNames = (page: Page) =>
  page
    .getByRole("table", { name: "Deployments" })
    .getByRole("row")
    .filter({ has: page.getByRole("cell") })
    .getByRole("link")
    .allTextContents();

test.describe("healthy", () => {
  test.use(scenario("healthy"));

  test("lists each deployment with its columns", async ({ page }) => {
    await page.goto(LIST);
    const table = page.getByRole("table", { name: "Deployments" });
    for (const name of [
      "Name",
      "Model",
      "Cloud",
      "Replicas",
      "Status",
      "Requests/s",
      "p95 TTFT",
      "Burn rate",
    ]) {
      await expect(table.getByRole("columnheader", { name })).toBeVisible();
    }
    const bot = table.getByRole("row", { name: /support-bot/ });
    await expect(bot).toContainText("models/qwen3-8b-support");
    await expect(bot).toContainText("EKS");
    await expect(bot).toContainText("1 of 1–4");
    await expect(bot).toContainText("Ready");
    await expect(bot).toContainText("14");
    await expect(bot).toContainText("312 ms");
    await expect(bot).toContainText("$0.80/h");
    await expect(page.getByRole("status")).toHaveText("2 deployments");

    const parked = table.getByRole("row", { name: /nightly-summarizer/ });
    await expect(parked).toContainText("Scaled to zero");
    await expect(parked).not.toContainText("Ready");
  });

  test("sorts by a column and keeps the order after a reload", async ({ page }) => {
    await page.goto(LIST);
    await expect.poll(() => rowNames(page)).toEqual(["nightly-summarizer", "support-bot"]);

    const burn = page.getByRole("columnheader", { name: "Burn rate" });
    await burn.getByRole("button").click();
    await expect(page).toHaveURL(/sort=burn/);
    const first = await rowNames(page);
    await expect(burn).not.toHaveAttribute("aria-sort", "none");

    await burn.getByRole("button").click();
    await expect.poll(() => rowNames(page)).toEqual([...first].reverse());
    await expect(page).toHaveURL(/dir=/);

    const before = await rowNames(page);
    await page.reload();
    await expect.poll(() => rowNames(page)).toEqual(before);
    await expect(page.getByRole("columnheader", { name: "Burn rate" })).not.toHaveAttribute(
      "aria-sort",
      "none",
    );
  });

  test("filters by cloud and by status, and keeps the filters after a reload", async ({ page }) => {
    await page.goto(LIST);
    await page.getByLabel("Cloud").selectOption({ label: "EKS" });
    await expect.poll(() => rowNames(page)).toEqual(["support-bot"]);
    await expect(page.getByRole("status")).toHaveText("1 of 2 deployments");
    await expect(page).toHaveURL(/cloud=aws/);

    await page.reload();
    await expect.poll(() => rowNames(page)).toEqual(["support-bot"]);
    await expect(page.getByLabel("Cloud")).toHaveValue("aws");

    await page.getByLabel("Status").selectOption({ label: "Scaling" });
    await expect(
      page.getByRole("heading", { name: "No deployments match these filters" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect.poll(() => rowNames(page)).toEqual(["nightly-summarizer", "support-bot"]);
    await expect(page).not.toHaveURL(/cloud=|status=/);
  });

  test("filters by the status the row shows: Ready leaves out a scaled-to-zero deployment", async ({
    page,
  }) => {
    await page.goto(LIST);
    await page.getByLabel("Status").selectOption({ label: "Ready" });
    await expect.poll(() => rowNames(page)).toEqual(["support-bot"]);
    await page.getByLabel("Status").selectOption({ label: "Scaled to zero" });
    await expect.poll(() => rowNames(page)).toEqual(["nightly-summarizer"]);
  });

  test("ignores an invalid filter in the URL", async ({ page }) => {
    await page.goto(`${LIST}&status=Exploded&sort=nonsense`);
    await expect.poll(() => rowNames(page)).toEqual(["nightly-summarizer", "support-bot"]);
  });

  test("opens a deployment from its name", async ({ page }) => {
    await page.goto(LIST);
    await page.getByRole("link", { name: "support-bot" }).click();
    await expect(page).toHaveURL(/\/deployments\/support-bot/);
    await expect(page.getByRole("heading", { level: 1, name: "support-bot" })).toBeVisible();
  });

  test("has no accessibility violations", async ({ page }) => {
    await page.goto(LIST);
    await expect(page.getByRole("table", { name: "Deployments" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

function fixture(count: number): Deployment[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `dep-${String(i + 1).padStart(3, "0")}`,
    model: "models/llama-3.1-8b-instruct",
    runtime: "vllm",
    tier: "interactive",
    pool: "l4-spot",
    cluster: i % 2 ? "eks-spoke-us-east-1" : "gke-spoke-us-central1",
    cloud: i % 2 ? "aws" : "gcp",
    replicas: { min: 1, max: 3, ready: 1 },
    slo: { ttftP95Ms: 800 },
    status: { phase: "Ready", message: "1 of 1 replicas ready" },
    metrics: { requestsPerSecond: i % 20, ttftP95Ms: 200 + i, tokensPerSecond: 40 },
    usdPerHour: 0.34,
    endpoint: `https://api.nebula.example.com/support-assistant/dep-${i}/v1`,
  }));
}

test.describe("500 deployments", () => {
  test.use(scenario("healthy"));

  test("renders only the rows in view and still reaches the last one", async ({ page }) => {
    await page.route("**/api/v1/projects/support-assistant/deployments?*", (route) =>
      route.fulfill({ json: { items: fixture(500), nextCursor: null } }),
    );
    await page.goto(LIST);
    await expect(page.getByRole("status")).toHaveText("500 deployments");

    const rows = page.getByRole("table", { name: "Deployments" }).getByRole("row");
    await expect(page.getByRole("link", { name: "dep-001" })).toBeVisible();
    expect(await rows.count()).toBeLessThan(50);
    // Axe measures a row that is half under the sticky header as a tiny target, so check at the top.
    await expectNoA11yViolations(page);

    await page.getByRole("region", { name: "Deployments list" }).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.getByRole("link", { name: "dep-500" })).toBeVisible();
    await expect(page.getByRole("link", { name: "dep-001" })).toHaveCount(0);
    expect(await rows.count()).toBeLessThan(50);
  });
});

test.describe("empty", () => {
  test.use(scenario("empty"));

  test("invites you to create the first deployment", async ({ page }) => {
    await page.goto(LIST);
    await expect(page.getByRole("heading", { name: "No deployments yet" })).toBeVisible();
    await expect(page.getByRole("link", { name: "New deployment" }).first()).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("degraded", () => {
  test.use(scenario("degraded"));

  test("shows a failed deployment as failed", async ({ page }) => {
    await page.goto(LIST);
    const bot = page.getByRole("row", { name: /support-bot/ });
    await expect(bot).toContainText("Failed");
    await expect(page.getByLabel("Status")).toBeVisible();
    await page.getByLabel("Status").selectOption({ label: "Failed" });
    await expect.poll(() => rowNames(page)).toEqual(["support-bot"]);
    await expectNoA11yViolations(page);
  });
});

test.describe("errors", () => {
  test.use(scenario("errors"));

  test("shows the problem and a retry action", async ({ page }) => {
    await page.goto(LIST);
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "Service unavailable" })).toBeVisible();
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});
