import type { Deployment, Metric, MetricSeries } from "./gen";
import { fnv1a, unitNoise } from "./hash";

export const STEP_SECONDS = 60;

export const WINDOW_MINUTES = { "15m": 15, "1h": 60, "6h": 360, "24h": 1440 } as const;
export type Window = keyof typeof WINDOW_MINUTES;

type Shape = { base: (d: Deployment) => number; noise: number };

const SHAPES: Record<Metric, Shape> = {
  ttft_p95_ms: { base: (d) => d.metrics.ttftP95Ms, noise: 0.12 },
  tokens_per_second: { base: (d) => d.metrics.tokensPerSecond, noise: 0.05 },
  requests_per_second: { base: (d) => d.metrics.requestsPerSecond, noise: 0.15 },
  replicas: { base: (d) => d.replicas.ready, noise: 0 },
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A deterministic series around the deployment's latest values: the value at a given
 * minute is a pure function of (deployment, metric, minute), so repeated requests agree.
 */
export function metricSeries(
  deployment: Deployment,
  metric: Metric,
  window: Window,
  nowMs: number,
): MetricSeries {
  const shape = SHAPES[metric];
  const base = shape.base(deployment);
  const seed = fnv1a(`${deployment.name}:${metric}`);
  const endSecond = Math.floor(nowMs / 1000 / STEP_SECONDS) * STEP_SECONDS;
  const count = WINDOW_MINUTES[window];

  const points: [number, number][] = [];
  for (let i = count - 1; i >= 0; i--) {
    const t = endSecond - i * STEP_SECONDS;
    points.push([t, valueAt(deployment, metric, base, shape.noise, seed, t)]);
  }
  return { metric, stepSeconds: STEP_SECONDS, points };
}

function valueAt(
  d: Deployment,
  metric: Metric,
  base: number,
  noise: number,
  seed: number,
  t: number,
): number {
  if (base === 0) return 0;
  if (metric === "replicas") {
    const wave = 0.7 * Math.sin(t / 1800);
    return Math.min(d.replicas.max, Math.max(d.replicas.min, Math.round(base + wave)));
  }
  const drift = 0.05 * Math.sin(t / 600);
  const jitter = noise * unitNoise(seed, t / STEP_SECONDS);
  return Math.max(0, round2(base * (1 + drift + jitter)));
}
