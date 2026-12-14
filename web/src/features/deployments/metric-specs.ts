import type { Deployment, Metric } from "@/api/gen/types.gen";

export interface MetricSpec {
  title: string;
  /** Shown beside the latest value, for example "ms". */
  unit: string;
  format: (value: number) => string;
  /** Replicas change in whole steps; the rest are smooth measurements. */
  step: boolean;
  /** A line to draw across the chart, such as the deployment's target for this metric. */
  target?: (deployment: Deployment) => { value: number; label: string };
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** One entry per metric the contract can send; the order here is the order on the page. */
export const metricSpecs: Record<Metric, MetricSpec> = {
  ttft_p95_ms: {
    title: "Time to first token, p95",
    unit: "ms",
    format: (v) => `${Math.round(v)} ms`,
    step: false,
    target: (d) => ({ value: d.slo.ttftP95Ms, label: `SLO ${d.slo.ttftP95Ms} ms` }),
  },
  tokens_per_second: {
    title: "Tokens per second",
    unit: "tokens/s",
    format: (v) => `${oneDecimal.format(v)} tokens/s`,
    step: false,
  },
  requests_per_second: {
    title: "Requests per second",
    unit: "req/s",
    format: (v) => `${oneDecimal.format(v)} req/s`,
    step: false,
  },
  replicas: { title: "Replicas", unit: "", format: (v) => `${Math.round(v)}`, step: true },
};

/** The metrics in page order. The spec record is exhaustive, so this cannot miss one. */
export const METRIC_ORDER = Object.keys(metricSpecs) as Metric[];
