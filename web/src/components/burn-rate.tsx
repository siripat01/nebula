import { formatUsd } from "@/lib/format";

interface BurnRateProps {
  usdPerHour: number;
  max: number;
}

export const burnShare = (usdPerHour: number, max: number) =>
  max > 0 ? Math.min(Math.max(usdPerHour / max, 0), 1) : 0;

export function BurnRate({ usdPerHour, max }: BurnRateProps) {
  const share = burnShare(usdPerHour, max);
  return (
    <div className="tnum flex items-center justify-end gap-2.5">
      {formatUsd(usdPerHour, { perHour: true })}
      <span className="h-1.5 w-21 overflow-hidden rounded-[3px] bg-rule" aria-hidden>
        <i className="block h-full bg-ink" style={{ width: `${share * 100}%` }} />
      </span>
    </div>
  );
}
