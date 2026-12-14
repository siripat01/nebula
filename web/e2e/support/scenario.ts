import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import type { ScenarioName } from "../../../api/mock/src/scenarios";

export const SCENARIO_HEADER = "x-nebula-scenario";

export function scenario(name: ScenarioName, isolate?: string) {
  return { extraHTTPHeaders: { [SCENARIO_HEADER]: isolate ? `${name}#${isolate}` : name } };
}

export async function expectNoA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}
