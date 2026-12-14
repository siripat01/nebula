import {
  getDeploymentMetricsOptions,
  getDeploymentOptions,
  getSpendSummaryOptions,
  listClustersOptions,
  listDeploymentsOptions,
  listProjectsOptions,
  listWorkloadsOptions,
} from "@/api/gen/@tanstack/react-query.gen";
import type { Metric } from "@/api/gen/types.gen";
import { LIVE_POLL_MS } from "./poll";

const live = { refetchInterval: LIVE_POLL_MS, refetchIntervalInBackground: false } as const;

const slow = { refetchInterval: 30_000, refetchIntervalInBackground: false } as const;

const LIST_LIMIT = 500;

export const METRICS_WINDOW = "1h";

export const projectsQuery = () => listProjectsOptions();

export const spendQuery = (project: string) => ({
  ...getSpendSummaryOptions({ path: { project } }),
  ...live,
});

export const clustersQuery = () => ({ ...listClustersOptions(), ...live });

export const workloadsQuery = (project: string) => ({
  ...listWorkloadsOptions({ path: { project } }),
  ...live,
});

export const deploymentsQuery = (project: string) => ({
  ...listDeploymentsOptions({ path: { project }, query: { limit: LIST_LIMIT } }),
  ...live,
});

export const deploymentQuery = (project: string, name: string) => ({
  ...getDeploymentOptions({ path: { project, name } }),
  ...live,
});

export const metricQuery = (project: string, name: string, metric: Metric) => ({
  ...getDeploymentMetricsOptions({
    path: { project, name },
    query: { metric, window: METRICS_WINDOW },
  }),
  ...slow,
});
