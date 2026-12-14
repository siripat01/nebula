import type { Store } from "../store";
import { NO_HISTORY, seedHealthy } from "./healthy";
import type { Scenario } from "./types";

function seedEmpty(): Store {
  const store = seedHealthy();
  for (const cluster of store.clusters) cluster.queue = { waiting: 0 };
  for (const state of store.projects.values()) {
    state.workloads = [];
    state.deployments = [];
    state.held = [];
    state.ledger = NO_HISTORY;
  }
  return store;
}

export const empty: Scenario = { name: "empty", seed: seedEmpty, latencyMs: 0 };
