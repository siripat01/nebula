import type { Store } from "../store";
import { seedHealthy, zeroSpend } from "./healthy";
import type { Scenario } from "./types";

function seedEmpty(): Store {
  const store = seedHealthy();
  for (const cluster of store.clusters) {
    cluster.gpus.busy = 0;
    cluster.usdPerHour = 0;
    cluster.queue = { waiting: 0 };
  }
  for (const state of store.projects.values()) {
    state.workloads = [];
    state.deployments = [];
    state.spend = zeroSpend(state.project.monthlyBudgetUsd);
  }
  return store;
}

export const empty: Scenario = { name: "empty", seed: seedEmpty, latencyMs: 0 };
