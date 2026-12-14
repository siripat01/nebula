import { degraded } from "./degraded";
import { empty } from "./empty";
import { errors } from "./errors";
import { healthy } from "./healthy";
import { slow } from "./slow";
import { SCENARIO_NAMES, type Scenario, type ScenarioName } from "./types";

export const scenarios: Record<ScenarioName, Scenario> = { healthy, empty, degraded, slow, errors };

export type { Scenario, ScenarioName };
export { SCENARIO_NAMES };

/** Reads `NEBULA_MOCK_SCENARIO`; an unknown name is a startup error, not a silent default. */
export function resolveScenario(name: string | undefined): Scenario {
  if (name === undefined || name === "") return healthy;
  const match = SCENARIO_NAMES.find((n) => n === name);
  if (!match) {
    throw new Error(
      `Unknown NEBULA_MOCK_SCENARIO '${name}'. Use one of: ${SCENARIO_NAMES.join(", ")}.`,
    );
  }
  return scenarios[match];
}
