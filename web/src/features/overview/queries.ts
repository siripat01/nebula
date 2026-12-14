import {
  getSpendSummaryOptions,
  listClustersOptions,
  listWorkloadsOptions,
} from "@/api/gen/@tanstack/react-query.gen";

/**
 * The three queries Overview needs. The route loader and the page both call this, so they
 * share cache keys. The workloads key matches the sidebar's counts query: one request serves both.
 */
export function overviewQueries(project: string) {
  const path = { project };
  return {
    spend: getSpendSummaryOptions({ path }),
    clusters: listClustersOptions(),
    workloads: listWorkloadsOptions({ path }),
  };
}
