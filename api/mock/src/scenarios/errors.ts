import { seedHealthy } from "./healthy";
import type { Scenario } from "./types";

export const errors: Scenario = {
  name: "errors",
  seed: seedHealthy,
  latencyMs: 0,
  failure: {
    type: "https://nebula.example.com/problems/unavailable",
    title: "Service unavailable",
    status: 503,
    detail: "The hub cannot reach the cost store. Try again in a few seconds.",
  },
};
