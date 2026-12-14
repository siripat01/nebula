import type { CSSProperties, ReactElement } from "react";
import { ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";

/** Series key to label and color. The color is a CSS value, normally one of the design tokens. */
export type ChartConfig = Record<string, { label: string; color: string }>;

interface ChartContainerProps {
  config: ChartConfig;
  className?: string;
  children: ReactElement;
  /** Text alternative: the chart is an image to assistive technology; the data table is the detail. */
  label: string;
}

/**
 * Sizes a Recharts chart to its box and exposes each series color as `--color-<key>` so marks
 * and legends read one source. Grid and axis text pick up the tokens here, not per chart.
 */
export function ChartContainer({ config, className, children, label }: ChartContainerProps) {
  const vars: CSSProperties & Record<`--color-${string}`, string> = {};
  for (const [key, { color }] of Object.entries(config)) vars[`--color-${key}`] = color;
  return (
    <div
      role="img"
      aria-label={label}
      style={vars}
      className={cn(
        "h-[180px] w-full text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted",
        "[&_.recharts-cartesian-grid_line]:stroke-rule",
        "[&_.recharts-surface]:outline-hidden",
        className,
      )}
    >
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

interface ChartTooltipProps {
  heading: string;
  value: string;
  label: string;
  color: string;
}

/** Value first, series name second, keyed by a short stroke of the series color. */
export function ChartTooltipCard({ heading, value, label, color }: ChartTooltipProps) {
  return (
    <div className="rounded-md border border-rule bg-surface px-3 py-2 text-xs shadow-md">
      <div className="text-muted">{heading}</div>
      <div className="mt-1 flex items-center gap-2">
        <i className="h-0.5 w-3.5 rounded-full" style={{ background: color }} aria-hidden />
        <span className="tnum text-sm font-semibold text-ink">{value}</span>
        <span className="text-muted">{label}</span>
      </div>
    </div>
  );
}
