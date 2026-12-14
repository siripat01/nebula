import type { Problem } from "../gen";
import type { Store } from "../store";

export const SCENARIO_NAMES = ["healthy", "empty", "degraded", "slow", "errors"] as const;
export type ScenarioName = (typeof SCENARIO_NAMES)[number];

export type Scenario = {
  name: ScenarioName;
  seed(): Store;
  latencyMs: number;
  failure?: Problem;
};
