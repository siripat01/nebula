import type {
  Capacity,
  Cloud,
  Cluster,
  ClusterGpus,
  Deployment,
  DeploymentSpec,
  Placement,
  Project,
  SpendCategory,
  Workload,
  WorkloadKind,
} from "./gen";

/**
 * A cluster as stored. How many of its GPUs are busy and what they cost per hour are not
 * stored: they follow from the workloads placed on it (see `derive.ts`).
 */
export type ClusterRecord = Omit<Cluster, "gpus" | "usdPerHour"> & {
  gpus: Omit<ClusterGpus, "busy">;
};

/** A workload that is not a deployment. Deployments are stored once, as `Deployment`. */
export type OwnedWorkload = Omit<Workload, "kind"> & {
  kind: Exclude<WorkloadKind, "ModelDeployment">;
};

/** GPUs and cost a project puts on a cluster, in the category the spend summary files it under. */
export type Load = {
  cluster: string;
  category: SpendCategory;
  gpus: number;
  usdPerHour: number;
};

/** Spend history, which no workload explains. */
export type Ledger = { todayUsd: number; monthToDateUsd: number; monthForecastUsd: number };

/** Everything the console shows for one project. */
export type ProjectState = {
  project: Project;
  workloads: OwnedWorkload[];
  deployments: Deployment[];
  /** Load that no listed workload accounts for, such as other users' notebooks. */
  held: Load[];
  ledger: Ledger;
};

/** The mock's only mutable state. Routes read it and the create path writes it. */
export type Store = {
  clusters: ClusterRecord[]; // platform-wide
  projects: Map<string, ProjectState>;
};

/** Price of one GPU per hour, by pool and cloud. */
export const POOL_USD_PER_GPU_HOUR: Record<string, Record<Cloud, number>> = {
  "l4-ondemand": { gcp: 0.71, aws: 0.8 },
  "l4-spot": { gcp: 0.34, aws: 0.42 },
};

export const capacityOfPool = (pool: string): Capacity =>
  pool.endsWith("spot") ? "spot" : "on-demand";

/** GPUs a deployment reserves: interactive and batch alike get at least one to start. */
export const gpusNeeded = ({ replicas }: { replicas: { min: number } }) =>
  Math.max(replicas.min, 1);

export const PENDING_MESSAGE = "Waiting for replicas";

/** Adds a Pending deployment on the chosen cluster. Its GPUs and cost show up through `derive.ts`. */
export function addDeployment(
  store: Store,
  projectName: string,
  spec: DeploymentSpec,
  placement: Placement,
): Deployment {
  const state = store.projects.get(projectName);
  const cluster = store.clusters.find((c) => c.name === placement.chosen.cluster);
  if (!state || !cluster) throw new Error("addDeployment: placement refers to a missing record");

  const deployment: Deployment = {
    name: spec.name,
    model: spec.model,
    runtime: spec.runtime,
    tier: spec.tier,
    pool: spec.pool,
    cluster: cluster.name,
    cloud: cluster.cloud,
    replicas: { min: spec.replicas.min, max: spec.replicas.max, ready: 0 },
    slo: spec.slo,
    status: { phase: "Pending", message: PENDING_MESSAGE },
    metrics: { requestsPerSecond: 0, ttftP95Ms: 0, tokensPerSecond: 0 },
    usdPerHour: placement.chosen.usdPerHour,
    endpoint: `https://api.nebula.example.com/${projectName}/${spec.name}/v1`,
  };
  state.deployments.push(deployment);
  return deployment;
}

/** Moves a Pending deployment to Ready. */
export function markReady(store: Store, projectName: string, name: string): void {
  const deployment = store.projects.get(projectName)?.deployments.find((d) => d.name === name);
  if (deployment?.status.phase !== "Pending") return;

  const ready = gpusNeeded(deployment);
  deployment.replicas.ready = ready;
  deployment.status = { phase: "Ready", message: `${ready} of ${ready} replicas ready` };
  deployment.metrics = {
    requestsPerSecond: 1,
    ttftP95Ms: Math.round(deployment.slo.ttftP95Ms * 0.4),
    tokensPerSecond: 42,
  };
}
