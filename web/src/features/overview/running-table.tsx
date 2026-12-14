import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { Cluster, Workload } from "@/api/gen/types.gen";
import { BurnRate } from "@/components/burn-rate";
import { CloudBadge } from "@/components/cloud-badge";
import { ScrollRegion } from "@/components/scroll-region";
import { StatusPill } from "@/components/status-pill";
import { gpuSummary } from "./live-workloads";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
});
const helper = createColumnHelper<typeof features, Workload>();
const initialState = { sorting: [{ id: "usdPerHour", desc: true }] };

interface RunningTableProps {
  workloads: Workload[];
  clusters: readonly Cluster[];
}

const HEAD = "border-b border-rule px-2.5 py-2 text-left font-medium text-muted";

export function RunningTable({ workloads, clusters }: RunningTableProps) {
  const cluster = (name: string) => clusters.find((c) => c.name === name);
  const max = Math.max(0, ...workloads.map((w) => w.usdPerHour));

  const columns = helper.columns([
    helper.accessor("name", { header: "Workload", enableSorting: false }),
    helper.display({
      id: "cloud",
      header: "Cloud",
      cell: ({ row }) => {
        const c = cluster(row.original.cluster);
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
      sortFn: sortFn_basic,
      cell: ({ getValue }) => <BurnRate usdPerHour={getValue()} max={max} />,
    }),
  ]);

  const table = useTable({ features, columns, data: workloads, initialState });

  return (
    <ScrollRegion label="Running now, scrollable">
      <table aria-labelledby="running-title" className="tnum mt-2 w-full border-collapse text-sm">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  scope="col"
                  className={header.column.id === "usdPerHour" ? `${HEAD} text-right` : HEAD}
                >
                  <table.FlexRender header={header} />
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-b border-rule last:border-b-0">
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-2.5 py-[11px] whitespace-nowrap">
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
