import type { Problem } from "../gen";
import type { Store } from "../store";

export const SCENARIO_NAMES = ["healthy", "empty", "degraded", "slow", "errors"] as const;
export type ScenarioName = (typeof SCENARIO_NAMES)[number];

/** A named starting state plus the cross-cutting behavior the middleware applies. */
export type Scenario = {
  name: ScenarioName;
  seed(): Store;
  latencyMs: number;
  /** When set, every `/api` route answers with this problem. */
  failure?: Problem;
};
