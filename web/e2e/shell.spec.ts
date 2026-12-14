import { expect, type Page, test } from "@playwright/test";

// The API is not required: with every call failing the shell must still render and navigate.

async function tabTo(page: Page, name: RegExp) {
  const target = page.getByRole("link", { name });
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

test("every page is reachable from the sidebar by keyboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();

  await tabTo(page, /^Deployments/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/deployments/);
  await expect(page.getByRole("heading", { level: 1, name: "Deployments" })).toBeVisible();

  await tabTo(page, /^New deployment/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/deployments\/new/);
  await expect(page.getByRole("heading", { level: 1, name: "New deployment" })).toBeVisible();

  await page.keyboard.press("Shift+Tab");
  await tabTo(page, /^Overview/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

const pages = [
  { url: "/", heading: "Overview" },
  { url: "/deployments", heading: "Deployments" },
  { url: "/deployments/new", heading: "New deployment" },
  { url: "/deployments/support-bot", heading: "support-bot" },
  { url: "/deployments/support-bot?tab=metrics", heading: "support-bot" },
  { url: "/deployments/support-bot?tab=playground", heading: "support-bot" },
];

for (const { url, heading } of pages) {
  test(`loads ${url} directly`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  });
}

test("an unknown tab falls back to summary", async ({ page }) => {
  await page.goto("/deployments/support-bot?tab=bogus");
  await expect(page.getByRole("link", { name: "Summary" })).toHaveAttribute("aria-current", "page");
});

test("the sidebar marks the current page", async ({ page }) => {
  await page.goto("/deployments");
  await expect(page.getByRole("link", { name: /^Deployments/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("link", { name: /^Overview/ })).not.toHaveAttribute(
    "aria-current",
    "page",
  );
});

test.describe("with no projects", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/projects", (route) =>
      route.fulfill({ json: { items: [], nextCursor: null } }),
    );
  });

  for (const url of ["/", "/deployments", "/deployments/new", "/deployments/support-bot"]) {
    test(`${url} says there are no projects and keeps the shell`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      await expect(page).toHaveTitle(/Projects/);
      expect(new URL(page.url()).searchParams.has("project")).toBe(false);
    });
  }
});
