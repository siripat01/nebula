import { expect, type Locator, type Page, test } from "@playwright/test";
import { scenario } from "./support/scenario";

test.use(scenario("healthy", "keyboard"));

const focused = (page: Page) => page.locator(":focus");

/** Presses Tab until `target` has focus, failing after `max` presses. Returns how many it took. */
async function tabTo(page: Page, target: Locator, max = 40): Promise<number> {
  const onTarget = target.and(focused(page));
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press("Tab");
    if ((await onTarget.count()) === 1) return presses;
  }
  throw new Error(`Tab never reached the target in ${max} presses`);
}

/** Each Tab press must land on the next listed control, in this order. */
async function expectTabOrder(page: Page, order: [role: string, name: string | RegExp][]) {
  for (const [role, name] of order) {
    await page.keyboard.press("Tab");
    await expect(focused(page)).toHaveAccessibleName(name);
    await expect(focused(page)).toHaveRole(role as "link");
  }
}

test("the shell and Overview are reachable in reading order", async ({ page }) => {
  await page.goto("/?project=support-assistant");
  await expect(page.getByRole("table", { name: "Running now" })).toBeVisible();
  await expectTabOrder(page, [
    ["link", "Skip to content"],
    ["link", "Overview"],
    ["link", /^Deployments/],
    ["combobox", "Project"],
    ["link", "New deployment"],
    ["button", "Show as table"],
  ]);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("table", { name: "Clusters, their GPUs, cost and queue" }),
  ).toBeVisible();
  await expect(focused(page)).toHaveAccessibleName("Show as map");
});

test("the skip link moves focus into the main content", async ({ page }) => {
  await page.goto("/?project=support-assistant");
  await expect(page.getByRole("table", { name: "Running now" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(focused(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("main").locator(":focus")).toHaveCount(1);
});

test("keyboard only: Deployments, a detail page, its tabs, the Playground, then a new deployment", async ({
  page,
}) => {
  await page.goto("/?project=support-assistant");
  await tabTo(page, page.getByRole("link", { name: /^Deployments/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Deployments" })).toBeVisible();

  // The list: filters, then sortable headers, then rows.
  await expectTabOrder(page, [
    ["combobox", "Project"],
    ["link", "New deployment"],
    ["combobox", "Status"],
    ["combobox", "Cloud"],
  ]);
  await tabTo(page, page.getByRole("button", { name: "Name" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("columnheader", { name: "Name" })).toHaveAttribute(
    "aria-sort",
    /ascending|descending/,
  );

  await tabTo(page, page.getByRole("link", { name: "support-bot" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "support-bot" })).toBeVisible();

  // The detail page: breadcrumb, then the three tabs in order.
  await tabTo(page, page.getByRole("link", { name: "Deployments", exact: true }).last());
  await expectTabOrder(page, [
    ["link", "Summary"],
    ["link", "Metrics"],
    ["link", "Playground"],
  ]);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=playground/);

  // The Playground: prompt, Send; Send starts a reply and Stop ends it, all from the keyboard.
  await tabTo(page, page.getByRole("textbox", { name: "Prompt" }));
  await page.keyboard.press("Tab");
  await expect(focused(page)).toHaveAccessibleName("Send");
  await page.keyboard.press("Enter");
  const stop = page.getByRole("button", { name: "Stop" });
  await expect(stop).toBeVisible();
  await expect(stop).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Stopped. The partial reply is kept.");
  await expect(page.getByRole("button", { name: "Send" })).toBeFocused();

  // The new deployment form: every field in order, then Enter previews.
  await page
    .getByRole("link", { name: /^Deployments/ })
    .first()
    .focus();
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("link", { name: "New deployment" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "New deployment" })).toBeVisible();
  await tabTo(page, page.getByLabel("Name", { exact: true }));
  await page.keyboard.type("keyboard-bot");
  await expectTabOrder(page, [
    ["textbox", "Model"],
    ["combobox", "Tier"],
    ["combobox", "GPU pool"],
    ["spinbutton", "Minimum replicas"],
    ["spinbutton", "Maximum replicas"],
    ["spinbutton", /^Time to first token/],
    ["button", "Preview placement"],
  ]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Placement" })).toContainText(
    "gke-spoke-us-central1",
  );
  await tabTo(page, page.getByRole("button", { name: "Create deployment" }));
});
