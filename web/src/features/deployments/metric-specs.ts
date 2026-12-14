import type { Metric } from "@/api/gen/types.gen";

export interface MetricSpec {
  title: string;
  /** Shown beside the latest value, for example "ms". */
  unit: string;
  format: (value: number) => string;
  /** Replicas change in whole steps; the rest are smooth measurements. */
  step: boolean;
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** One entry per metric the contract can send; the order here is the order on the page. */
export const metricSpecs: Record<Metric, MetricSpec> = {
  ttft_p95_ms: {
    title: "Time to first token, p95",
    unit: "ms",
    format: (v) => `${Math.round(v)} ms`,
    step: false,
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

export const METRIC_ORDER = [
  "ttft_p95_ms",
  "tokens_per_second",
  "requests_per_second",
  "replicas",
] as const satisfies readonly Metric[];
