import { Link } from "@tanstack/react-router";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  type SortingState,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useRef } from "react";
import type { Deployment } from "@/api/gen/types.gen";
import { BurnRate } from "@/components/burn-rate";
import { CloudBadge } from "@/components/cloud-badge";
import { StatusPill } from "@/components/status-pill";
import { clouds } from "@/lib/registries";
import { isSortKey, type SortKey } from "./search";

/** Above this many rows only the ones in view are rendered. */
export const VIRTUALIZE_ABOVE = 100;
const ROW_HEIGHT = 49;

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
});
const helper = createColumnHelper<typeof features, Deployment>();

/** Column ids are the `sort` search-param values. */
const COLUMNS = helper.columns([
  helper.accessor("name", { id: "name", header: "Name", sortFn: sortFn_text }),
  helper.accessor("model", { id: "model", header: "Model", sortFn: sortFn_text }),
  helper.accessor((d) => clouds[d.cloud].label, {
    id: "cloud",
    header: "Cloud",
    sortFn: sortFn_text,
  }),
  helper.accessor((d) => d.replicas.ready, {
    id: "replicas",
    header: "Replicas",
    sortFn: sortFn_basic,
  }),
  helper.accessor((d) => d.status.phase, { id: "status", header: "Status", sortFn: sortFn_text }),
  helper.accessor((d) => d.metrics.requestsPerSecond, {
    id: "rps",
    header: "Requests/s",
    sortFn: sortFn_basic,
  }),
  helper.accessor((d) => d.metrics.ttftP95Ms, {
    id: "ttft",
    header: "p95 TTFT",
    sortFn: sortFn_basic,
  }),
  helper.accessor("usdPerHour", { id: "burn", header: "Burn rate", sortFn: sortFn_basic }),
]);

/** Fixed layout keeps the columns still while virtualized rows come and go. */
const WIDTH: Partial<Record<SortKey, string>> = {
  model: "w-[210px]",
  cloud: "w-[72px]",
  replicas: "w-[96px]",
  status: "w-[88px]",
  rps: "w-[104px]",
  ttft: "w-[100px]",
  burn: "w-[156px]",
};
const RIGHT: ReadonlySet<string> = new Set<SortKey>(["rps", "ttft", "burn"]);

function Cell({
  deployment,
  column,
  max,
}: {
  deployment: Deployment;
  column: SortKey;
  max: number;
}) {
  switch (column) {
    case "name":
      return (
        <Link
          to="/deployments/$name"
          params={{ name: deployment.name }}
          search={(prev) => ({ project: prev.project, tab: "summary" })}
          className="truncate font-medium underline-offset-2 hover:underline"
        >
          {deployment.name}
        </Link>
      );
    case "model":
      return <span className="truncate text-muted">{deployment.model}</span>;
    case "cloud":
      return <CloudBadge cloud={deployment.cloud} />;
    case "replicas":
      return (
        <span>
          {deployment.replicas.ready}{" "}
          <span className="text-muted">
            of {deployment.replicas.min}–{deployment.replicas.max}
          </span>
        </span>
      );
    case "status":
      return <StatusPill phase={deployment.status.phase} />;
    case "rps":
      return <span>{deployment.metrics.requestsPerSecond}</span>;
    case "ttft": {
      const { ttftP95Ms } = deployment.metrics;
      if (ttftP95Ms === 0) return <span className="text-muted">–</span>;
      const slow = ttftP95Ms > deployment.slo.ttftP95Ms;
      return (
        <span className={slow ? "font-medium text-warn" : undefined}>
          {ttftP95Ms} ms
          {slow && <span className="sr-only"> over the {deployment.slo.ttftP95Ms} ms target</span>}
        </span>
      );
    }
    case "burn":
      return <BurnRate usdPerHour={deployment.usdPerHour} max={max} />;
  }
}

function SortIcon({ sorted }: { sorted: false | "asc" | "desc" }) {
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return <Icon className={sorted ? "size-3.5" : "size-3.5 opacity-40"} aria-hidden />;
}

interface DeploymentsTableProps {
  deployments: Deployment[];
  sorting: SortingState;
  onSortingChange: (next: SortingState) => void;
}

export function DeploymentsTable({ deployments, sorting, onSortingChange }: DeploymentsTableProps) {
  const table = useTable({
    features,
    columns: COLUMNS,
    data: deployments,
    state: { sorting },
    onSortingChange: (updater) =>
      onSortingChange(typeof updater === "function" ? updater(sorting) : updater),
    enableSortingRemoval: false,
    getRowId: (deployment) => deployment.name,
  });
  const rows = table.getRowModel().rows;
  const max = Math.max(0, ...deployments.map((d) => d.usdPerHour));

  const virtual = rows.length > VIRTUALIZE_ABOVE;
  const scrollRef = useRef<HTMLElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    enabled: virtual,
  });

  // Rows have a fixed height, so the rows out of view are replaced by two spacer rows.
  const items = virtual ? virtualizer.getVirtualItems() : rows.map((_, index) => ({ index }));
  const first = items[0]?.index ?? 0;
  const last = items.at(-1)?.index ?? -1;
  const spaceBefore = virtual ? first * ROW_HEIGHT : 0;
  const spaceAfter = virtual ? (rows.length - 1 - last) * ROW_HEIGHT : 0;

  return (
    <section
      ref={scrollRef}
      aria-label="Deployments list"
      // Scrollable regions must be reachable by keyboard.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: scroll region
      tabIndex={0}
      className={virtual ? "max-h-[70vh] overflow-auto" : "overflow-x-auto"}
    >
      <table
        aria-label="Deployments"
        aria-rowcount={rows.length + 1}
        className="tnum w-full min-w-[900px] table-fixed border-collapse text-sm"
      >
        <thead className="sticky top-0 z-10 bg-surface">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-rule">
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const id = header.column.id;
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={
                      sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"
                    }
                    className={`px-2.5 font-medium whitespace-nowrap ${isSortKey(id) ? (WIDTH[id] ?? "") : ""} ${RIGHT.has(id) ? "text-right" : "text-left"}`}
                  >
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className={`inline-flex items-center gap-1 rounded-sm py-2 ${sorted ? "text-ink" : "text-muted"} hover:text-ink`}
                    >
                      <table.FlexRender header={header} />
                      <SortIcon sorted={sorted} />
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {spaceBefore > 0 && <tr aria-hidden style={{ height: spaceBefore }} />}
          {items.map(({ index }) => {
            const row = rows[index];
            if (!row) return null;
            return (
              <tr
                key={row.id}
                aria-rowindex={index + 2}
                style={{ height: ROW_HEIGHT }}
                className="border-b border-rule last:border-b-0"
              >
                {row.getAllCells().map((cell) => {
                  const id = cell.column.id;
                  return (
                    <td
                      key={cell.id}
                      className={`overflow-hidden px-2.5 ${RIGHT.has(id) ? "text-right" : ""}`}
                    >
                      {isSortKey(id) && <Cell deployment={row.original} column={id} max={max} />}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {spaceAfter > 0 && <tr aria-hidden style={{ height: spaceAfter }} />}
        </tbody>
      </table>
    </section>
  );
}
