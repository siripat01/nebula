import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, scenario } from "./support/scenario";

const NEW = "/deployments/new?project=support-assistant";

async function fill(page: Page, name: string) {
  await page.getByLabel("Name", { exact: true }).fill(name);
}

const preview = (page: Page) => page.getByRole("button", { name: "Preview placement" });
const minimum = (page: Page) => page.getByRole("spinbutton", { name: "Minimum replicas" });
const maximum = (page: Page) => page.getByRole("spinbutton", { name: "Maximum replicas" });
const placement = (page: Page) => page.getByRole("region", { name: "Placement" });

test.describe("healthy", () => {
  test.use(scenario("healthy", "new-deployment"));

  test("previews the chosen cluster, the cost and every candidate", async ({ page }) => {
    await page.goto(NEW);
    await expect(page.getByRole("button", { name: "Create deployment" })).toHaveCount(0);
    await expectNoA11yViolations(page);

    await fill(page, "faq-bot");
    await preview(page).click();

    await expect(placement(page)).toContainText("gke-spoke-us-central1");
    await expect(placement(page)).toContainText("$0.71/h");
    const candidates = placement(page).getByRole("table");
    await expect(candidates.getByRole("row", { name: /gke-spoke-us-central1/ })).toContainText(
      "Chosen",
    );
    await expect(candidates.getByRole("row", { name: /eks-spoke-us-east-1/ })).toContainText(
      "$0.80/h",
    );
    await expect(page.getByRole("button", { name: "Create deployment" })).toBeEnabled();
    await expectNoA11yViolations(page);
  });

  test("steps the replica limits with buttons and arrow keys, and stops at the bounds", async ({
    page,
  }) => {
    await page.goto(NEW);
    await expect(minimum(page)).toHaveValue("1");
    await expect(maximum(page)).toHaveValue("2");

    await page.getByRole("button", { name: "Fewer minimum replicas" }).click();
    await expect(minimum(page)).toHaveValue("0");
    await expect(page.getByRole("button", { name: "Fewer minimum replicas" })).toBeDisabled();
    await page.getByRole("button", { name: "More minimum replicas" }).click();
    await expect(minimum(page)).toHaveValue("1");

    await maximum(page).focus();
    await page.keyboard.press("ArrowUp");
    await expect(maximum(page)).toHaveValue("3");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(maximum(page)).toHaveValue("1");
    await page.keyboard.press("ArrowDown");
    await expect(maximum(page)).toHaveValue("1");
    await expect(page.getByRole("button", { name: "Fewer maximum replicas" })).toBeDisabled();
    await expectNoA11yViolations(page);
  });

  test("shows the cost at the maximum after a preview, and marks it out of date after a change", async ({
    page,
  }) => {
    await page.goto(NEW);
    await expect(page.getByText(/^Up to /)).toHaveCount(0);
    await fill(page, "cost-bot");
    await maximum(page).fill("4");
    await preview(page).click();
    await expect(placement(page)).toContainText("$0.71/h");
    await expect(page.getByText("Up to $2.84/h at 4 replicas", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Fewer maximum replicas" }).click();
    await expect(page.getByText("Up to $2.84/h at 4 replicas, out of date")).toBeVisible();
    await preview(page).click();
    await expect(page.getByText("Up to $2.13/h at 3 replicas", { exact: true })).toBeVisible();
  });

  test("prices the maximum per replica when the preview is for more than one", async ({ page }) => {
    await page.goto(NEW);
    await fill(page, "cost-min-bot");
    await minimum(page).fill("2");
    await maximum(page).fill("4");
    await preview(page).click();
    await expect(placement(page)).toContainText("$1.42/h");
    await expect(page.getByText("Up to $2.84/h at 4 replicas", { exact: true })).toBeVisible();
  });

  test("Enter in a field previews instead of creating", async ({ page }) => {
    await page.goto(NEW);
    await fill(page, "enter-bot");
    await page.getByLabel("Name", { exact: true }).press("Enter");
    await expect(placement(page)).toContainText("$0.71/h");
    await expect(page).toHaveURL(/\/deployments\/new/);
  });

  test("shows what is wrong with each field and sends nothing", async ({ page }) => {
    await page.goto(NEW);
    let requests = 0;
    await page.route("**/deployments?*", (route) => {
      if (route.request().method() === "POST") requests += 1;
      return route.continue();
    });
    await preview(page).click();
    await expect(page.getByText("Enter a name")).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute("aria-invalid", "true");

    await fill(page, "Bad_Name");
    await minimum(page).fill("3");
    await maximum(page).fill("2");
    await page.getByLabel("Time to first token target (ms)").fill("0");
    await preview(page).click();
    await expect(
      page.getByText(/Use lowercase letters, digits and dashes, starting/),
    ).toBeVisible();
    await expect(page.getByText("Maximum replicas must be at least the minimum")).toBeVisible();
    await expect(page.getByText("Target must be above 0")).toBeVisible();
    await expectNoA11yViolations(page);
    expect(requests).toBe(0);
  });

  test("changing the form marks the preview out of date and blocks Create", async ({ page }) => {
    await page.goto(NEW);
    await fill(page, "stale-bot");
    await preview(page).click();
    await expect(page.getByRole("button", { name: "Create deployment" })).toBeEnabled();

    await page.getByLabel("GPU pool").selectOption("l4-spot");
    await expect(page.getByText("The form changed since this preview")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create deployment" })).toBeDisabled();

    await preview(page).click();
    await expect(page.getByText("The form changed since this preview")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Create deployment" })).toBeEnabled();
  });

  test("editing while the dry run is pending leaves the preview out of date", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/deployments?dryRun=true", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(NEW);
    await fill(page, "race-bot");
    await preview(page).click();
    await expect(page.getByRole("button", { name: "Checking placement" })).toBeDisabled();

    await page.getByLabel("GPU pool").selectOption("l4-spot");
    release();

    await expect(placement(page)).toContainText("$0.71/h");
    await expect(page.getByText("The form changed since this preview")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create deployment" })).toBeDisabled();
  });

  test("a name that is taken shows the problem inline", async ({ page }) => {
    await page.goto(NEW);
    await fill(page, "support-bot");
    await preview(page).click();

    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Already exists");
    await expect(alert).toContainText("Deployment 'support-bot' already exists");
    await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("A deployment with this name already exists")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create deployment" })).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("Create adds the deployment, opens it and puts it in the list", async ({ page }) => {
    await page.goto("/deployments?project=support-assistant");
    await expect(page.getByRole("table", { name: "Deployments" })).toBeVisible();

    await page.getByRole("link", { name: "New deployment" }).click();
    await fill(page, "launch-bot");
    await preview(page).click();
    await expect(placement(page)).toContainText("$0.71/h");
    await page.getByRole("button", { name: "Create deployment" }).click();

    await expect(page).toHaveURL(/\/deployments\/launch-bot\?.*project=support-assistant/);
    await expect(page.getByRole("heading", { level: 1, name: "launch-bot" })).toBeVisible();
    const toast = page.getByRole("region", { name: /^Notification/ }).getByRole("status");
    await expect(toast).toContainText("Deployment launch-bot created");
    await expect(toast).toContainText("Placed on gke-spoke-us-central1");
    await page.keyboard.press("Escape");
    await expect(toast).toHaveCount(0);

    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Deployments" })
      .click();
    const row = page.getByRole("table", { name: "Deployments" }).getByRole("row", {
      name: /launch-bot/,
    });
    await expect(row).toBeVisible();
    await expect(row).toContainText("GKE");
    await expect(row).toContainText("$0.71/h");
  });
});

test.describe("degraded", () => {
  test.use(scenario("degraded", "new-deployment-degraded"));

  test("says why a cluster was ruled out", async ({ page }) => {
    await page.goto(NEW);
    await fill(page, "degraded-bot");
    await preview(page).click();
    const rejected = placement(page)
      .getByRole("table")
      .getByRole("row", { name: /eks-spoke-us-east-1/ });
    await expect(rejected).toContainText("Spoke is disconnected");
    await expect(rejected).not.toContainText("Chosen");
  });
});

test.describe("no capacity", () => {
  test.use(scenario("healthy", "new-deployment-capacity"));

  test("shows the 503 problem and keeps the form", async ({ page }) => {
    await page.route("**/deployments?dryRun=true", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "about:blank",
          title: "No capacity",
          status: 503,
          detail: "No connected spoke has free l4-ondemand GPUs.",
        }),
      }),
    );
    await page.goto(NEW);
    await fill(page, "no-room-bot");
    await preview(page).click();
    await expect(page.getByRole("alert")).toContainText("No capacity");
    await expect(page.getByRole("alert")).toContainText("No connected spoke has free");
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("no-room-bot");
  });
});
