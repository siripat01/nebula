import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, scenario } from "./support/scenario";

test.use(scenario("healthy", "keyboard"));

const focused = (page: Page) => page.locator(":focus");

async function tabTo(page: Page, target: Locator, max = 40): Promise<number> {
  const onTarget = target.and(focused(page));
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press("Tab");
    if ((await onTarget.count()) === 1) return presses;
  }
  throw new Error(`Tab never reached the target in ${max} presses`);
}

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
    ["button", "Search"],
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

  await expectTabOrder(page, [
    ["combobox", "Project"],
    ["link", "New deployment"],
    ["radio", /^All, 2$/],
    ["radio", /^All, 2$/],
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

  await tabTo(page, page.getByRole("link", { name: "Deployments", exact: true }).last());
  await expectTabOrder(page, [
    ["link", "Summary"],
    ["link", "Metrics"],
    ["link", "Playground"],
  ]);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=playground/);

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

test("the command palette opens with Ctrl+K, filters, and goes where Enter says", async ({
  page,
}) => {
  await page.goto("/?project=support-assistant");
  await expect(page.getByRole("table", { name: "Running now" })).toBeVisible();
  await page.keyboard.press("Control+K");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  const search = palette.getByRole("combobox");
  await expect(search).toBeFocused();
  await expect(palette.getByRole("option", { name: "Overview" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expectNoA11yViolations(page);

  await page.keyboard.type("qwen");
  await expect(palette.getByRole("option")).toHaveCount(1);
  await expect(palette.getByRole("option", { name: /support-bot/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/deployments\/support-bot\?.*project=support-assistant/);
  await expect(page.getByRole("heading", { level: 1, name: "support-bot" })).toBeVisible();
  await expect(palette).toHaveCount(0);
});

test("the command palette moves with the arrow keys, switches project, and Escape returns focus", async ({
  page,
}) => {
  await page.goto("/?project=support-assistant");
  await expect(page.getByRole("table", { name: "Running now" })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Search" });
  await trigger.click();
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(palette.getByRole("option", { name: "Deployments" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(palette.getByRole("option").last()).toHaveAttribute("aria-selected", "true");

  await page.keyboard.type("research");
  await expect(palette.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/project=research-sandbox/);

  await page.keyboard.press("Control+K");
  await expect(palette).toBeVisible();
  await page.keyboard.type("zzzz");
  await expect(palette.getByRole("status")).toHaveText('No match for "zzzz".');
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("Escape returns focus to the control that had it when the palette opened", async ({
  page,
}) => {
  await page.goto("/deployments?project=support-assistant");
  await expect(page.getByRole("link", { name: "support-bot" })).toBeVisible();
  const sort = page.getByRole("button", { name: "Name" });
  await sort.focus();
  await page.keyboard.press("Control+K");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
  await expect(sort).toBeFocused();
});
