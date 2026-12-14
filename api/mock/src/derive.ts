import type {
  Cluster,
  Deployment,
  SpendCategory,
  SpendSummary,
  Workload,
  WorkloadKind,
  WorkloadStatus,
} from "./gen";
import { round4 } from "./round";
import {
  type ClusterRecord,
  capacityOfPool,
  gpusNeeded,
  type Load,
  type ProjectState,
  type Store,
} from "./store";

/**
 * What the API shows is projected from the stored records on every read, so a record exists
 * once and a change to it (a new deployment) reaches every view that counts it.
 */

const CATEGORY_OF: Record<WorkloadKind, SpendCategory> = {
  TrainingRun: "training",
  ModelDeployment: "inference",
  Workspace: "workspaces",
};
const CATEGORIES: readonly SpendCategory[] = ["training", "inference", "workspaces", "idle"];

/** A pending or failed deployment keeps its reservation; a running one holds what it serves on. */
function gpuCount(d: Deployment): number {
  return d.status.phase === "Pending" || d.status.phase === "Failed"
    ? gpusNeeded(d)
    : d.replicas.ready;
}

function workloadStatus(d: Deployment): WorkloadStatus {
  const { phase, message } = d.status;
  if (phase === "Ready" && d.replicas.ready > 0) {
    return { phase: "Running", message: `Serving ${d.metrics.requestsPerSecond} req/s` };
  }
  if (phase === "Ready") return { phase: "Idle", message };
  if (phase === "Scaling") return { phase: "Running", message };
  return { phase, message };
}

export function workloadOf(store: Store, d: Deployment): Workload {
  const cluster = store.clusters.find((c) => c.name === d.cluster);
  return {
    kind: "ModelDeployment",
    name: d.name,
    cluster: d.cluster,
    gpus: { count: gpuCount(d), type: cluster?.gpus.type ?? "", capacity: capacityOfPool(d.pool) },
    status: workloadStatus(d),
    usdPerHour: d.usdPerHour,
  };
}

export const workloadsOf = (store: Store, state: ProjectState): Workload[] => [
  ...state.workloads,
  ...state.deployments.map((d) => workloadOf(store, d)),
];

/** A queued run is waiting for GPUs. A placed deployment has them reserved while its replicas start. */
const holdsGpus = (w: Workload) => w.kind === "ModelDeployment" || w.status.phase !== "Pending";

const loadsOf = (store: Store, state: ProjectState): Load[] => [
  ...workloadsOf(store, state).map((w) => ({
    cluster: w.cluster,
    category: CATEGORY_OF[w.kind],
    gpus: holdsGpus(w) ? w.gpus.count : 0,
    usdPerHour: w.usdPerHour,
  })),
  ...state.held,
];

const total = (rows: readonly { usdPerHour: number }[]) =>
  round4(rows.reduce((sum, r) => sum + r.usdPerHour, 0));

export function clusterOf(store: Store, record: ClusterRecord): Cluster {
  const loads = [...store.projects.values()]
    .flatMap((state) => loadsOf(store, state))
    .filter((l) => l.cluster === record.name);
  const busy = loads.reduce((sum, l) => sum + l.gpus, 0);
  return { ...record, gpus: { ...record.gpus, busy }, usdPerHour: total(loads) };
}

export function spendOf(store: Store, state: ProjectState): SpendSummary {
  const loads = loadsOf(store, state);
  return {
    usdPerHour: total(loads),
    byCategory: CATEGORIES.map((category) => ({
      category,
      usdPerHour: total(loads.filter((l) => l.category === category)),
    })),
    ...state.ledger,
    monthBudgetUsd: state.project.monthlyBudgetUsd,
  };
}
