import type {
  Capacity,
  Cloud,
  Cluster,
  Deployment,
  DeploymentSpec,
  Placement,
  Project,
  SpendSummary,
  Workload,
} from "./gen";

/** Everything the console shows for one project. */
export type ProjectState = {
  project: Project;
  workloads: Workload[];
  deployments: Deployment[];
  spend: SpendSummary;
};

/** The mock's only mutable state. Routes read it and the create path writes it. */
export type Store = {
  clusters: Cluster[]; // platform-wide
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
export const gpusNeeded = (spec: DeploymentSpec) => Math.max(spec.replicas.min, 1);

export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export const PENDING_MESSAGE = "Waiting for replicas";

/** Adds a Pending deployment on the chosen cluster and reserves its GPUs there. */
export function addDeployment(
  store: Store,
  projectName: string,
  spec: DeploymentSpec,
  placement: Placement,
): Deployment {
  const state = store.projects.get(projectName);
  const cluster = store.clusters.find((c) => c.name === placement.chosen.cluster);
  if (!state || !cluster) throw new Error("addDeployment: placement refers to a missing record");

  const { usdPerHour } = placement.chosen;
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
    usdPerHour,
    endpoint: `https://api.nebula.example.com/${projectName}/${spec.name}/v1`,
  };
  state.deployments.push(deployment);
  state.workloads.push({
    kind: "ModelDeployment",
    name: spec.name,
    cluster: cluster.name,
    gpus: { count: gpusNeeded(spec), type: cluster.gpus.type, capacity: capacityOfPool(spec.pool) },
    status: { phase: "Pending", message: PENDING_MESSAGE },
    usdPerHour,
  });
  cluster.gpus.busy += gpusNeeded(spec);
  cluster.usdPerHour = round4(cluster.usdPerHour + usdPerHour);
  return deployment;
}

/** Moves a Pending deployment and its workload row to Ready/Running. */
export function markReady(store: Store, projectName: string, name: string): void {
  const state = store.projects.get(projectName);
  const deployment = state?.deployments.find((d) => d.name === name);
  const workload = state?.workloads.find((w) => w.kind === "ModelDeployment" && w.name === name);
  if (deployment?.status.phase !== "Pending") return;

  const ready = Math.max(deployment.replicas.min, 1);
  deployment.replicas.ready = ready;
  deployment.status = { phase: "Ready", message: `${ready} of ${ready} replicas ready` };
  deployment.metrics = {
    requestsPerSecond: 1,
    ttftP95Ms: Math.round(deployment.slo.ttftP95Ms * 0.4),
    tokensPerSecond: 42,
  };
  if (workload) workload.status = { phase: "Running", message: "Serving 1 req/s" };
}
