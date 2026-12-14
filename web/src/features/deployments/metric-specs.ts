import type { Deployment, Metric } from "@/api/gen/types.gen";

export interface MetricSpec {
  title: string;
  unit: string;
  format: (value: number) => string;
  step: boolean;
  target?: (deployment: Deployment) => { value: number; label: string };
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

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

export const METRIC_ORDER = Object.keys(metricSpecs) as Metric[];
