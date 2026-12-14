import { getDeploymentMetricsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { METRIC_ORDER } from "./metric-specs";

export const METRICS_WINDOW = "1h";

/** Series are one-minute steps, so a refresh every 30 s is plenty. */
export const metricsPolling = {
  refetchInterval: 30_000,
  refetchIntervalInBackground: false,
} as const;

/** One query per series, all started together. */
export function metricsQueries(path: { project: string; name: string }) {
  return METRIC_ORDER.map((metric) =>
    getDeploymentMetricsOptions({ path, query: { metric, window: METRICS_WINDOW } }),
  );
}

/** The metrics tab pulls in the charting library, so it is a chunk of its own. */
export const loadMetricsPanel = () => import("./metrics-panel");
