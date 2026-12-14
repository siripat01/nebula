import { Link } from "@tanstack/react-router";
import { type SortingState, sortFn_basic, sortFn_text, useTable } from "@tanstack/react-table";
import { useMemo } from "react";
import type { Deployment } from "@/api/gen/types.gen";
import { BurnRate } from "@/components/burn-rate";
import { CloudBadge } from "@/components/cloud-badge";
import { columnHelperFor, DataTable, dataTableFeatures } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { clouds, deploymentPhase, phaseTone, ttftStatus } from "@/lib/registries";

/** Above this many rows only the ones in view are rendered. */
export const VIRTUALIZE_ABOVE = 100;
const ROW_HEIGHT = 49;

const helper = columnHelperFor<Deployment>();

/**
 * One definition per column: what it sorts by, how a cell shows it, and its layout. The ids are
 * the `sort` search-param values (see `SORT_KEYS`). Widths are fixed so the columns stay still
 * while virtualized rows come and go.
 */
export const deploymentColumns = (maxUsdPerHour: number) =>
  helper.columns([
    helper.accessor("name", {
      id: "name",
      header: "Name",
      sortFn: sortFn_text,
      cell: ({ row }) => (
        <Link
          to="/deployments/$name"
          params={{ name: row.original.name }}
          search={(prev) => ({ project: prev.project, tab: "summary" })}
          className="truncate font-medium underline-offset-2 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    }),
    helper.accessor("model", {
      id: "model",
      header: "Model",
      sortFn: sortFn_text,
      meta: { width: "w-[210px]" },
      cell: ({ getValue }) => <span className="truncate text-muted">{getValue()}</span>,
    }),
    helper.accessor((d) => clouds[d.cloud].label, {
      id: "cloud",
      header: "Cloud",
      sortFn: sortFn_text,
      meta: { width: "w-[72px]" },
      cell: ({ row }) => <CloudBadge cloud={row.original.cloud} />,
    }),
    helper.accessor((d) => d.replicas.ready, {
      id: "replicas",
      header: "Replicas",
      sortFn: sortFn_basic,
      meta: { width: "w-[96px]" },
      cell: ({ row: { original: d } }) => (
        <span>
          {d.replicas.ready}{" "}
          <span className="text-muted">
            of {d.replicas.min}–{d.replicas.max}
          </span>
        </span>
      ),
    }),
    helper.accessor((d) => phaseTone[deploymentPhase(d)].label, {
      id: "status",
      header: "Status",
      sortFn: sortFn_text,
      meta: { width: "w-[88px]" },
      cell: ({ row }) => <StatusPill phase={deploymentPhase(row.original)} />,
    }),
    helper.accessor((d) => d.metrics.requestsPerSecond, {
      id: "rps",
      header: "Requests/s",
      sortFn: sortFn_basic,
      meta: { width: "w-[104px]", align: "right" },
      cell: ({ getValue }) => <span>{getValue()}</span>,
    }),
    helper.accessor((d) => d.metrics.ttftP95Ms, {
      id: "ttft",
      header: "p95 TTFT",
      sortFn: sortFn_basic,
      meta: { width: "w-[100px]", align: "right" },
      cell: ({ row: { original: d } }) => {
        const ttft = ttftStatus(d);
        if (ttft.state === "idle") return <span className="text-muted">–</span>;
        return (
          <span className={ttft.state === "over" ? "font-medium text-warn" : undefined}>
            {ttft.ms} ms
            {ttft.state === "over" && (
              <span className="sr-only"> over the {ttft.target} ms target</span>
            )}
          </span>
        );
      },
    }),
    helper.accessor("usdPerHour", {
      id: "burn",
      header: "Burn rate",
      sortFn: sortFn_basic,
      meta: { width: "w-[156px]", align: "right" },
      cell: ({ getValue }) => <BurnRate usdPerHour={getValue()} max={maxUsdPerHour} />,
    }),
  ]);

interface DeploymentsTableProps {
  deployments: Deployment[];
  sorting: SortingState;
  onSortingChange: (next: SortingState) => void;
}

export function DeploymentsTable({ deployments, sorting, onSortingChange }: DeploymentsTableProps) {
  const max = Math.max(0, ...deployments.map((d) => d.usdPerHour));
  const columns = useMemo(() => deploymentColumns(max), [max]);
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: deployments,
    state: { sorting },
    onSortingChange: (updater) =>
      onSortingChange(typeof updater === "function" ? updater(sorting) : updater),
    enableSortingRemoval: false,
    getRowId: (deployment) => deployment.name,
  });

  return (
    <DataTable
      table={table}
      label="Deployments list"
      tableProps={{ "aria-label": "Deployments", className: "min-w-[900px] table-fixed" }}
      rowHeight={ROW_HEIGHT}
      virtualizeAbove={VIRTUALIZE_ABOVE}
    />
  );
}
