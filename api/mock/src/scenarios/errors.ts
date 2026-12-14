import { unavailable } from "../problem";
import { seedHealthy } from "./healthy";
import type { Scenario } from "./types";

export const errors: Scenario = {
  name: "errors",
  seed: seedHealthy,
  latencyMs: 0,
  failure: unavailable("The hub cannot reach the cost store. Try again in a few seconds.").problem,
};
