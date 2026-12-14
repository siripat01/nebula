import { useTable } from "@tanstack/react-table";
import { useMemo } from "react";
import type { Cluster, Workload } from "@/api/gen/types.gen";
import { BurnRate } from "@/components/burn-rate";
import { CloudBadge } from "@/components/cloud-badge";
import { columnHelperFor, DataTable, dataTableFeatures } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { gpuSummary } from "./gpu-summary";

const helper = columnHelperFor<Workload>();

interface RunningTableProps {
  workloads: Workload[];
  clusters: readonly Cluster[];
}

export function RunningTable({ workloads, clusters }: RunningTableProps) {
  // Most expensive first. The order is fixed, so no column offers to re-sort it.
  const byCost = useMemo(
    () => [...workloads].sort((a, b) => b.usdPerHour - a.usdPerHour),
    [workloads],
  );
  const max = Math.max(0, ...workloads.map((w) => w.usdPerHour));

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor("name", { header: "Workload" }),
        helper.display({
          id: "cloud",
          header: "Cloud",
          cell: ({ row }) => {
            const c = clusters.find((cluster) => cluster.name === row.original.cluster);
            return c ? (
              <CloudBadge cloud={c.cloud} region={c.region} />
            ) : (
              <span className="text-muted">{row.original.cluster}</span>
            );
          },
        }),
        helper.display({ id: "gpus", header: "GPUs", cell: ({ row }) => gpuSummary(row.original) }),
        helper.display({
          id: "status",
          header: "Status",
          cell: ({ row }) => (
            <StatusPill phase={row.original.status.phase}>{row.original.status.message}</StatusPill>
          ),
        }),
        helper.accessor("usdPerHour", {
          header: "Burn rate",
          meta: { align: "right" },
          cell: ({ getValue }) => <BurnRate usdPerHour={getValue()} max={max} />,
        }),
      ]),
    [clusters, max],
  );

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: byCost,
    enableSorting: false,
  });

  return (
    <DataTable
      table={table}
      label="Running now, scrollable"
      tableProps={{ "aria-labelledby": "running-title", className: "mt-2" }}
    />
  );
}
