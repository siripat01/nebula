import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, scenario } from "./support/scenario";

const OVERVIEW = "/?project=support-assistant";

test.describe("healthy", () => {
  test.use(scenario("healthy"));

  test("shows the spend meter with four categories", async ({ page }) => {
    await page.goto(OVERVIEW);
    const meter = page.getByRole("region", { name: "Spend" });
    await expect(meter.getByText("$4.12", { exact: true })).toBeVisible();
    await expect(meter.getByText("per hour right now")).toBeVisible();
    for (const text of [
      "Training $1.90/h",
      "Inference $1.28/h",
      "Workspaces $0.62/h",
      "Idle GPUs $0.32/h",
    ]) {
      await expect(meter.getByRole("listitem").filter({ hasText: text })).toBeVisible();
    }
    await expect(meter).toContainText("$61.40 today");
    await expect(meter).toContainText("$412 of $1,000 this month, on track to finish at $880");
  });

  test("draws the hub and both spokes with their GPUs, cost and queue", async ({ page }) => {
    await page.goto(OVERVIEW);
    const map = page.getByRole("img", { name: /Hub gke-hub-us-central1, with 2 spokes/ });
    await expect(map).toBeVisible();
    await expect(map.getByText("Hub", { exact: true })).toBeVisible();
    await expect(map.getByText("GKE spoke")).toBeVisible();
    await expect(map.getByText("EKS spoke")).toBeVisible();
    await expect(map.getByText("8 of 12 GPUs busy · $2.67/h")).toBeVisible();
    await expect(map.getByText("3 of 8 GPUs busy · $1.45/h")).toBeVisible();
    await expect(map.getByText("qwen-support-lora · 2 GPU")).toBeVisible();
    await expect(map.getByText("1 run waiting for a spot L4")).toBeVisible();
    await expect(map.getByText("Nothing waiting")).toBeVisible();
  });

  test("offers the map as a table", async ({ page }) => {
    await page.goto(OVERVIEW);
    const toggle = page.getByRole("button", { name: "Show as table" });
    await toggle.click();
    const table = page.getByRole("table", { name: "Clusters, their GPUs, cost and queue" });
    await expect(table.getByRole("row")).toHaveCount(4);
    await expect(table.getByRole("row", { name: /gke-spoke-us-central1.*8 of 12/ })).toBeVisible();
    await expect(page.getByRole("img", { name: /Hub gke-hub/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Show as map" }).click();
    await expect(page.getByRole("img", { name: /Hub gke-hub/ })).toBeVisible();
  });

  test("lists running workloads, most expensive first", async ({ page }) => {
    await page.goto(OVERVIEW);
    const table = page.getByRole("table", { name: "Running now" });
    const names = table.getByRole("row").filter({ hasNot: page.getByRole("columnheader") });
    await expect(names).toHaveCount(4);
    await expect(names.nth(0)).toContainText("qwen-support-lora");
    await expect(names.nth(0)).toContainText("Step 1,840 of 3,000");
    await expect(names.nth(0)).toContainText("2 × L4 spot");
    await expect(names.nth(0)).toContainText("GKE us-central1");
    await expect(names.nth(3)).toContainText("nok-notebook");

    const costs = await table.getByRole("cell", { name: /^\$\d+\.\d{2}\/h$/ }).allTextContents();
    const numbers = costs.map((c) => Number(c.replace(/[$/h]/g, "")));
    expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
    await expect(page.getByText("4 workloads, sorted by cost")).toBeVisible();
  });

  test("has no accessibility violations", async ({ page }) => {
    await page.goto(OVERVIEW);
    await expect(page.getByRole("table", { name: "Running now" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("picks the first project when none is in the URL", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/project=support-assistant/);
    await expect(page.getByRole("region", { name: "Spend" })).toBeVisible();
  });
});

test.describe("slow", () => {
  test.use(scenario("slow"));

  test("starts the three requests together and shows a skeleton while they run", async ({
    page,
  }) => {
    const watched = ["/spend/summary", "/clusters", "/workloads"];
    const started = new Map<string, number>();
    const finished = new Map<string, number>();
    const key = (url: string) => watched.find((w) => new URL(url).pathname.endsWith(w));
    page.on("request", (r) => {
      const k = key(r.url());
      if (k && !started.has(k)) started.set(k, Date.now());
    });
    page.on("requestfinished", (r) => {
      const k = key(r.url());
      if (k && !finished.has(k)) finished.set(k, Date.now());
    });

    await page.goto(OVERVIEW);
    await expect(page.getByRole("status", { name: "Loading overview" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Spend" })).toBeVisible();

    expect([...started.keys()].sort()).toEqual([...watched].sort());
    expect(Math.max(...started.values())).toBeLessThan(Math.min(...finished.values()));
  });
});

test.describe("empty", () => {
  test.use(scenario("empty"));

  test("says nothing is running and still draws the clusters", async ({ page }) => {
    await page.goto(OVERVIEW);
    await expect(page.getByRole("heading", { name: "Nothing is running" })).toBeVisible();
    await expect(page.getByRole("link", { name: "New deployment" }).first()).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Spend" }).getByText("$0.00/h").first(),
    ).toBeVisible();
    await expect(page.getByText("0 of 12 GPUs busy · $0.00/h")).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("degraded", () => {
  test.use(scenario("degraded"));

  test("shows the disconnected spoke and failed workloads distinctly", async ({ page }) => {
    // The spoke went quiet 15 minutes before the shared store was seeded. Set the browser's clock
    // 15 minutes after that, wherever the run is in time.
    const response = await page.request.get("/api/v1/clusters");
    const { items } = (await response.json()) as {
      items: { connected: boolean; lastSeen: string }[];
    };
    const spoke = items.find((cluster) => !cluster.connected);
    if (!spoke) throw new Error("the degraded scenario has no disconnected cluster");
    await page.clock.install({ time: Date.parse(spoke.lastSeen) + 15 * 60_000 });
    await page.goto(OVERVIEW);
    const map = page.getByRole("img", { name: /Hub gke-hub/ });
    await expect(map.getByText("Disconnected, last seen 15 min ago")).toBeVisible();
    await expect(map.getByText("Not pulling work from the hub")).toBeVisible();
    await expect(map.getByText("2 runs waiting for a spot L4")).toBeVisible();
    const table = page.getByRole("table", { name: "Running now" });
    await expect(
      table.getByText("Spoke eks-spoke-us-east-1 is disconnected").first(),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe("errors", () => {
  test.use(scenario("errors"));

  test("shows the problem and a retry action", async ({ page }) => {
    await page.goto("/");
    const alert = page.getByRole("alert");
    await expect(alert.getByRole("heading", { name: "Service unavailable" })).toBeVisible();
    await expect(alert).toContainText("The hub cannot reach the cost store.");
    await expectNoA11yViolations(page);

    const retried = page.waitForRequest((r) => r.url().includes("/api/v1/projects"));
    await alert.getByRole("button", { name: "Try again" }).click();
    await retried;
    await expect(alert).toBeVisible();
  });
});
