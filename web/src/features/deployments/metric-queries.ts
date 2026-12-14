import { metricQuery } from "@/api/queries";
import { METRIC_ORDER } from "./metric-specs";

/** One query per series, all started together. */
export const metricsQueries = (project: string, name: string) =>
  METRIC_ORDER.map((metric) => metricQuery(project, name, metric));

/** The metrics tab pulls in the charting library, so it is a chunk of its own. */
export const loadMetricsPanel = () => import("./metrics-panel");
