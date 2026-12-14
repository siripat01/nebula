import type { Store } from "../store";
import { seedHealthy } from "./healthy";
import type { Scenario } from "./types";

const STALE_SECONDS = 15 * 60;

function seedDegraded(): Store {
  const now = Date.now();
  const store = seedHealthy(now);

  const eks = store.clusters.find((c) => c.name === "eks-spoke-us-east-1");
  if (eks) {
    eks.connected = false;
    eks.lastSeen = new Date(now - STALE_SECONDS * 1000).toISOString();
  }
  const gke = store.clusters.find((c) => c.name === "gke-spoke-us-central1");
  if (gke) gke.queue = { waiting: 2, reason: "waiting for a spot L4" };

  const state = store.projects.get("support-assistant");
  if (!state) throw new Error("healthy seed lost support-assistant");

  const bot = state.deployments.find((d) => d.name === "support-bot");
  if (bot) {
    bot.replicas.ready = 0;
    bot.status = { phase: "Failed", message: "Spoke eks-spoke-us-east-1 is disconnected" };
    bot.metrics = { requestsPerSecond: 0, ttftP95Ms: 0, tokensPerSecond: 0 };
  }
  // A deployment's workload row follows its status; the other workloads on the spoke fail here.
  for (const w of state.workloads) {
    if (w.cluster === "eks-spoke-us-east-1") {
      w.status = { phase: "Failed", message: "Spoke eks-spoke-us-east-1 is disconnected" };
    }
  }
  state.workloads.push({
    kind: "TrainingRun",
    name: "qwen-support-lora-v2",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 4, type: "L4", capacity: "spot" },
    status: { phase: "Pending", message: "Waiting for a spot L4" },
    usdPerHour: 0,
  });
  return store;
}

export const degraded: Scenario = { name: "degraded", seed: seedDegraded, latencyMs: 0 };
