import { metricQuery } from "@/api/queries";
import { METRIC_ORDER } from "./metric-specs";

export const metricsQueries = (project: string, name: string) =>
  METRIC_ORDER.map((metric) => metricQuery(project, name, metric));

export const loadMetricsPanel = () => import("./metrics-panel");
