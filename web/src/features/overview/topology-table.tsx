import type { Cluster } from "@/api/gen/types.gen";
import { CloudBadge } from "@/components/cloud-badge";
import { ScrollRegion } from "@/components/scroll-region";
import { formatDuration, formatUsd } from "@/lib/format";

/** The map's text equivalent: one row per cluster with the same facts. */
export function TopologyTable({ clusters, now }: { clusters: readonly Cluster[]; now: number }) {
  return (
    <ScrollRegion label="Clusters, scrollable">
      <table className="tnum w-full border-collapse text-sm">
        <caption className="sr-only">Clusters, their GPUs, cost and queue</caption>
        <thead>
          <tr className="border-b border-rule text-left text-muted">
            <th scope="col" className="px-2.5 py-2 font-medium">
              Cluster
            </th>
            <th scope="col" className="px-2.5 py-2 font-medium">
              Cloud
            </th>
            <th scope="col" className="px-2.5 py-2 font-medium">
              Role
            </th>
            <th scope="col" className="px-2.5 py-2 font-medium">
              GPUs busy
            </th>
            <th scope="col" className="px-2.5 py-2 text-right font-medium">
              Cost
            </th>
            <th scope="col" className="px-2.5 py-2 font-medium">
              Queue
            </th>
            <th scope="col" className="px-2.5 py-2 font-medium">
              Connection
            </th>
          </tr>
        </thead>
        <tbody>
          {clusters.map((c) => (
            <tr key={c.name} className="border-b border-rule last:border-b-0">
              <th scope="row" className="px-2.5 py-2.5 text-left font-normal">
                {c.name}
              </th>
              <td className="px-2.5 py-2.5">
                <CloudBadge cloud={c.cloud} region={c.region} />
              </td>
              <td className="px-2.5 py-2.5 capitalize">{c.role}</td>
              <td className="px-2.5 py-2.5">
                {c.role === "hub" ? "None" : `${c.gpus.busy} of ${c.gpus.total}`}
              </td>
              <td className="px-2.5 py-2.5 text-right">
                {formatUsd(c.usdPerHour, { perHour: true })}
              </td>
              <td className="px-2.5 py-2.5">
                {c.queue.waiting === 0 ? "Nothing waiting" : `${c.queue.waiting} waiting`}
              </td>
              <td className="px-2.5 py-2.5">
                {c.connected
                  ? "Connected"
                  : `Disconnected, last seen ${formatDuration((now - Date.parse(c.lastSeen)) / 1000)} ago`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
