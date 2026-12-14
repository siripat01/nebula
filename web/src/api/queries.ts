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

/**
 * Every query the console runs, one factory each. A loader, a page and the sidebar that ask for
 * the same data call the same factory, so they share a cache key and one request serves them all.
 * Each factory carries its own polling policy: components never add one.
 */

/** Refetch every 5 s while the tab is visible, never in the background. */
const live = { refetchInterval: 5_000, refetchIntervalInBackground: false } as const;

/** Series are one-minute steps, so a refresh every 30 s is plenty. */
const slow = { refetchInterval: 30_000, refetchIntervalInBackground: false } as const;

/** The list asks for the contract's largest page, so filtering and sorting see every row in M1. */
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
