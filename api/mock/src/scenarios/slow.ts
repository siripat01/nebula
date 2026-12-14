import { seedHealthy } from "./healthy";
import type { Scenario } from "./types";

export const slow: Scenario = { name: "slow", seed: seedHealthy, latencyMs: 1500 };
