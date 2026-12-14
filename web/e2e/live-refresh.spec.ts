import { expect, type Page, test } from "@playwright/test";
import { scenario } from "./support/scenario";

const OVERVIEW = "/?project=support-assistant";
const WATCHED = ["/spend/summary", "/clusters", "/workloads"] as const;

test.use(scenario("healthy"));

/** Requests seen so far per watched path. */
function countRequests(page: Page) {
  const counts = new Map<string, number>(WATCHED.map((path) => [path, 0]));
  page.on("request", (request) => {
    const path = WATCHED.find((w) => new URL(request.url()).pathname.endsWith(w));
    if (path) counts.set(path, (counts.get(path) ?? 0) + 1);
  });
  return () => Object.fromEntries(counts);
}

/** Freezes page time so only `clock.runFor` moves it. Network and rendering still run. */
async function freezeClock(page: Page) {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
}

/**
 * TanStack Query reads `document.visibilityState` at each interval tick and listens for
 * `visibilitychange` on window to refetch on focus. Headless Chromium never backgrounds a page,
 * so the test sets both.
 */
async function setVisibility(page: Page, state: "visible" | "hidden") {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, state);
}

test("Overview refetches spend, clusters and workloads every 5 s while visible", async ({
  page,
}) => {
  await freezeClock(page);
  const requests = countRequests(page);
  await page.goto(OVERVIEW);
  await expect(page.getByRole("region", { name: "Spend" })).toBeVisible();
  await expect.poll(requests).toEqual({ "/spend/summary": 1, "/clusters": 1, "/workloads": 1 });

  await page.clock.runFor(4_900);
  expect(requests()).toEqual({ "/spend/summary": 1, "/clusters": 1, "/workloads": 1 });

  await page.clock.runFor(200);
  await expect.poll(requests).toEqual({ "/spend/summary": 2, "/clusters": 2, "/workloads": 2 });

  // The interval restarts when a response lands, so let the responses land before moving on.
  await page.waitForLoadState("networkidle");
  await page.clock.runFor(5_100);
  await expect.poll(requests).toEqual({ "/spend/summary": 3, "/clusters": 3, "/workloads": 3 });
});

test("Overview issues no requests while the page is hidden and resumes when it is visible", async ({
  page,
}) => {
  await freezeClock(page);
  const requests = countRequests(page);
  await page.goto(OVERVIEW);
  await expect(page.getByRole("region", { name: "Spend" })).toBeVisible();
  await expect.poll(requests).toEqual({ "/spend/summary": 1, "/clusters": 1, "/workloads": 1 });

  await setVisibility(page, "hidden");
  await page.clock.runFor(30_000);
  // Wait for anything in flight, so a late request cannot slip in after the assertion.
  await page.waitForLoadState("networkidle");
  expect(requests()).toEqual({ "/spend/summary": 1, "/clusters": 1, "/workloads": 1 });

  await setVisibility(page, "visible");
  await page.clock.runFor(5_100);
  await expect.poll(() => requests()["/spend/summary"]).toBeGreaterThan(1);
  await expect.poll(() => requests()["/clusters"]).toBeGreaterThan(1);
  await expect.poll(() => requests()["/workloads"]).toBeGreaterThan(1);
});
