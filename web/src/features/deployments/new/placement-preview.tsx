import type { Placement } from "@/api/gen/types.gen";
import { formatDuration, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Where the API says a deployment would run, and why the other clusters were not chosen. */
export function PlacementPreview({ placement, stale }: { placement: Placement; stale: boolean }) {
  const { chosen, candidates } = placement;
  return (
    <div className={cn(stale && "opacity-60")}>
      {stale && (
        <p className="mb-3 rounded-md bg-warn-bg px-3 py-2 text-[13px] text-warn">
          The form changed since this preview. Preview again before creating.
        </p>
      )}
      <p className="text-sm text-muted">Would run on</p>
      <p className="mt-0.5 font-display text-xl font-semibold">{chosen.cluster}</p>
      <p className="tnum mt-1 font-display text-[32px] leading-none font-semibold">
        {formatUsd(chosen.usdPerHour, { perHour: true })}
      </p>
      <p className="mt-2 text-sm text-muted">
        {chosen.pool}. {chosen.reason}.
      </p>

      <h3 className="mt-5 mb-1 text-sm font-medium">Clusters considered</h3>
      <table className="tnum w-full border-collapse text-sm">
        <caption className="sr-only">
          Candidate clusters, their cost and why each was or was not chosen
        </caption>
        <thead>
          <tr className="border-b border-rule text-left text-muted">
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Cluster
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Cost
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Wait
            </th>
            <th scope="col" className="py-1.5 pl-2 font-medium">
              Result
            </th>
          </tr>
        </thead>
        <tbody>
          {candidates.map((c) => {
            const isChosen = c.cluster === chosen.cluster && c.rejected === undefined;
            return (
              <tr key={c.cluster} className="border-b border-rule align-top last:border-b-0">
                <th scope="row" className="py-2 pr-2 text-left font-normal">
                  {c.cluster}
                </th>
                <td className="px-2 py-2 text-right">
                  {formatUsd(c.usdPerHour, { perHour: true })}
                </td>
                <td className="px-2 py-2 text-right">
                  {c.waitSeconds === 0 ? "None" : formatDuration(c.waitSeconds)}
                </td>
                <td className="py-2 pl-2">
                  {isChosen ? (
                    <span className="rounded-full bg-ok-bg px-2 py-0.5 text-[13px] font-medium text-ok-text">
                      Chosen
                    </span>
                  ) : (
                    <span className="text-muted">{c.rejected ?? "Ranked lower"}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
