import { useSuspenseQueries } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import type { Cloud, Deployment, MetricSeries } from "@/api/gen/types.gen";
import { ChartContainer, ChartTooltipCard } from "@/components/ui/chart";
import { clouds } from "@/lib/registries";
import { metricsPolling, metricsQueries } from "./metric-queries";
import { type MetricSpec, metricSpecs } from "./metric-specs";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const clockOf = (unixSeconds: number) => time.format(new Date(unixSeconds * 1000));

interface Point {
  t: number;
  value: number;
}

const toPoints = (series: MetricSeries): Point[] =>
  series.points.map(([t, value]) => ({ t, value }));

/** Marks carry cloud identity: the deployment's cloud color, one series per chart. */
const SERIES_COLOR: Record<Cloud, string> = {
  gcp: "var(--gcp)",
  aws: "var(--aws)",
};

function summarize(spec: MetricSpec, points: Point[]): string {
  const values = points.map((p) => p.value);
  const last = values.at(-1);
  if (last === undefined) return `${spec.title}: no data in the last hour`;
  return `${spec.title}, last hour. Latest ${spec.format(last)}, lowest ${spec.format(Math.min(...values))}, highest ${spec.format(Math.max(...values))}.`;
}

interface SeriesChartProps {
  series: MetricSeries;
  spec: MetricSpec;
  color: string;
  /** A target to draw as a reference line, for example the time-to-first-token SLO. */
  target?: { value: number; label: string };
}

function SeriesChart({ series, spec, color, target }: SeriesChartProps) {
  const points = toPoints(series);
  const latest = points.at(-1);
  const axis = yAxisFor(spec, points, target?.value);
  const tooltip = ({ active, payload, label }: TooltipContentProps) => {
    const value = payload[0]?.value;
    if (!active || typeof value !== "number" || typeof label !== "number") return null;
    return (
      <ChartTooltipCard
        heading={clockOf(label)}
        value={spec.format(value)}
        label={spec.title}
        color={color}
      />
    );
  };

  return (
    <section
      aria-label={spec.title}
      className="rounded-lg border border-rule bg-surface px-4 pt-3.5 pb-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-base font-semibold">{spec.title}</h3>
        <p className="tnum font-display text-xl font-semibold">
          {latest ? spec.format(latest.value) : "–"}
          <span className="sr-only"> now</span>
        </p>
      </div>
      <ChartContainer
        config={{ value: { label: spec.title, color } }}
        label={summarize(spec, points)}
        className="mt-2"
      >
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={clockOf}
            tickLine={false}
            axisLine={false}
            tickMargin={6}
            minTickGap={40}
          />
          <YAxis
            width={44}
            tickLine={false}
            axisLine={false}
            allowDecimals={!spec.step}
            domain={[0, axis.max]}
            ticks={axis.ticks}
            tickFormatter={(v: number) => (spec.step ? String(v) : oneOrWhole(v))}
          />
          <Tooltip content={tooltip} cursor={{ stroke: "var(--muted)", strokeWidth: 1 }} />
          {target && (
            <ReferenceLine
              y={target.value}
              stroke="var(--muted)"
              strokeDasharray="4 4"
              label={{
                value: target.label,
                position: "insideTopRight",
                fill: "var(--muted)",
                fontSize: 12,
              }}
            />
          )}
          <Line
            dataKey="value"
            type={spec.step ? "stepAfter" : "monotone"}
            stroke="var(--color-value)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </section>
  );
}

/** Rounds up to 1, 2, 2.5, 5 or 10 times a power of ten, so the top gridline is a round number. */
function niceCeil(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

/** Evenly spaced round ticks from zero; whole numbers for a stepped series like replicas. */
function yAxisFor(spec: MetricSpec, points: Point[], target = 0): { max: number; ticks: number[] } {
  const top = Math.max(1, target, ...points.map((p) => p.value));
  if (spec.step) {
    const max = Math.ceil(top);
    const stride = Math.ceil(max / 4);
    return {
      max: Math.ceil(max / stride) * stride,
      ticks: ticksTo(Math.ceil(max / stride) * stride, stride),
    };
  }
  const max = niceCeil(top * 1.05);
  return { max, ticks: ticksTo(max, max / 4) };
}

const ticksTo = (max: number, stride: number) =>
  Array.from({ length: Math.round(max / stride) + 1 }, (_, i) => i * stride);

const oneOrWhole = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** The same numbers as the charts, for anyone who cannot use a plot. */
function DataTable({ results }: { results: MetricSeries[] }) {
  const [first] = results;
  if (!first) return null;
  return (
    <details className="mt-4 rounded-lg border border-rule bg-surface px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">Show the data as a table</summary>
      <section
        // Scrollable regions must be reachable by keyboard.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scroll region
        tabIndex={0}
        aria-label="Metrics data"
        className="mt-3 max-h-72 overflow-auto"
      >
        <table className="tnum w-full border-collapse text-sm">
          <caption className="sr-only">Metrics over the last hour, one row per minute</caption>
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-rule text-left text-muted">
              <th scope="col" className="px-2 py-1.5 font-medium">
                Time
              </th>
              {results.map((s) => (
                <th key={s.metric} scope="col" className="px-2 py-1.5 text-right font-medium">
                  {metricSpecs[s.metric].title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {first.points.map(([t], row) => (
              <tr key={t} className="border-b border-rule last:border-b-0">
                <th scope="row" className="px-2 py-1 text-left font-normal">
                  {clockOf(t)}
                </th>
                {results.map((s) => (
                  <td key={s.metric} className="px-2 py-1 text-right">
                    {metricSpecs[s.metric].format(s.points[row]?.[1] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </details>
  );
}

export function MetricsPanel({ deployment, project }: { deployment: Deployment; project: string }) {
  const queries = metricsQueries({ project, name: deployment.name });
  const results = useSuspenseQueries({
    queries: queries.map((q) => ({ ...q, ...metricsPolling })),
    combine: (all) => all.map((r) => r.data),
  });
  const color = SERIES_COLOR[deployment.cloud];

  return (
    <>
      <p className="mb-3 text-[13px] text-muted">
        Last hour on {clouds[deployment.cloud].label}, one point per minute.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {results.map((series) => (
          <SeriesChart
            key={series.metric}
            series={series}
            spec={metricSpecs[series.metric]}
            color={color}
            target={
              series.metric === "ttft_p95_ms"
                ? { value: deployment.slo.ttftP95Ms, label: `SLO ${deployment.slo.ttftP95Ms} ms` }
                : undefined
            }
          />
        ))}
      </div>
      <DataTable results={results} />
    </>
  );
}
