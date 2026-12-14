import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const SCENARIO_HEADER = "x-nebula-scenario";

export type ScenarioName = "healthy" | "empty" | "degraded" | "slow" | "errors";

/**
 * `test.use(scenario("errors"))` points every request of a spec at that mock scenario.
 * `isolate` gives the spec a private copy of the mock's state when it writes.
 */
export function scenario(name: ScenarioName, isolate?: string) {
  return { extraHTTPHeaders: { [SCENARIO_HEADER]: isolate ? `${name}#${isolate}` : name } };
}

/** Fails with the rule ids and the offending nodes when WCAG 2.x A/AA is violated. */
export async function expectNoA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}
