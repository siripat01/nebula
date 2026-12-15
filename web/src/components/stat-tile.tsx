import type { ReactNode } from "react";
import { Sparkline } from "@/components/sparkline";
import { cn } from "@/lib/utils";

interface StatTileProps {
  label: string;
  value: ReactNode;
  /** Omit while the series loads or if it failed. */
  series?: readonly number[];
  target?: { value: number; current: number; label: string };
  tone?: "default" | "warn";
}

export function StatTile({ label, value, series, target, tone = "default" }: StatTileProps) {
  const warn = tone === "warn";
  return (
    <div className="rounded-[10px] border border-rule bg-surface px-3.5 py-3">
      <div className="text-[13px] text-muted">{label}</div>
      <div
        className={cn(
          "tnum mt-1.5 font-display text-[26px] leading-[1.1] font-semibold tracking-[-0.01em] [&_small]:font-sans [&_small]:text-[13px] [&_small]:font-medium [&_small]:text-muted",
          warn && "text-warn",
        )}
      >
        {value}
      </div>
      {target && (
        <>
          <div aria-hidden className="relative mt-2.5 h-1.5 rounded-[3px] bg-rule">
            <i
              className={cn("absolute inset-y-0 left-0 rounded-[3px]", warn ? "bg-warn" : "bg-ink")}
              style={{ width: `${Math.min(target.current / target.value, 1) * 100}%` }}
            />
          </div>
          <div className="mt-1.5 text-xs text-muted">
            {warn && <span className="font-medium text-warn">Over target. </span>}
            {target.label}
          </div>
        </>
      )}
      {series && <Sparkline values={series} />}
    </div>
  );
}
