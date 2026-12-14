import { expect, test } from "@playwright/test";
import { scenario } from "./support/scenario";

test.use(scenario("healthy"));

const P = "project=support-assistant";
const PAGES = [
  { url: `/?${P}`, title: "Overview · Nebula", ready: "Running now" },
  { url: `/deployments?${P}`, title: "Deployments · Nebula", ready: "Deployments list" },
  {
    url: `/deployments/support-bot?${P}`,
    title: "support-bot · Nebula",
    ready: "Deployment sections",
  },
  {
    url: `/deployments/support-bot?${P}&tab=metrics`,
    title: "support-bot · Nebula",
    ready: "Time to first token, p95",
  },
  {
    url: `/deployments/support-bot?${P}&tab=playground`,
    title: "support-bot · Nebula",
    ready: "Deployment sections",
  },
  { url: `/deployments/new?${P}`, title: "New deployment · Nebula", ready: "Deployment settings" },
];

for (const { url, title, ready } of PAGES) {
  test.describe(url, () => {
    test("has a page title that names the page", async ({ page }) => {
      await page.goto(url);
      await expect(page).toHaveTitle(title);
    });

    test("reflows at 320 px without scrolling the page sideways (WCAG 1.4.10)", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.goto(url);
      await expect(page.getByLabel(ready).first()).toBeVisible();
      const [scrollWidth, innerWidth] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    });
  });
}

test("a focused chart shows a focus ring (WCAG 2.4.7)", async ({ page }) => {
  await page.goto(`/deployments/support-bot?${P}&tab=metrics`);
  const chart = page
    .getByRole("img", { name: /Time to first token, p95/ })
    .locator("svg")
    .first();
  await chart.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(chart).toBeFocused();
  expect(await chart.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
});
