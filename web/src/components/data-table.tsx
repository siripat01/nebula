import {
  createColumnHelper,
  createSortedRowModel,
  FlexRender,
  type ReactTable,
  type RowData,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { ScrollRegion } from "@/components/scroll-region";
import { cn } from "@/lib/utils";

/** A column states its own layout in `meta`, so a table keeps no side tables of widths and alignment. */
export interface ColumnLayout {
  /** A Tailwind width class. Only needed when the table is `table-fixed`. */
  width?: string;
  align?: "right";
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnMeta: {} as ColumnLayout,
});

export type DataTableFeatures = typeof features;

/** Every table in the console uses these features, so a column helper and `DataTable` agree on types. */
export const dataTableFeatures = features;
export const columnHelperFor = <TData extends RowData>() =>
  createColumnHelper<DataTableFeatures, TData>();

function SortIcon({ sorted }: { sorted: false | "asc" | "desc" }) {
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return <Icon className={sorted ? "size-3.5" : "size-3.5 opacity-40"} aria-hidden />;
}

interface DataTableProps<TData extends RowData> {
  table: ReactTable<DataTableFeatures, TData>;
  /** Names the scrollable region around the table. */
  label: string;
  tableProps: Pick<ComponentProps<"table">, "aria-label" | "aria-labelledby" | "className">;
  /**
   * Fixed row height. With `virtualizeAbove`, a table of more rows than that renders only the
   * rows in view, and the rows out of view are two spacer rows of this height.
   */
  rowHeight?: number;
  virtualizeAbove?: number;
}

/** The head, sort buttons, scroll region and optional virtualization that every table shares. */
export function DataTable<TData extends RowData>({
  table,
  label,
  tableProps,
  rowHeight,
  virtualizeAbove,
}: DataTableProps<TData>) {
  const rows = table.getRowModel().rows;
  const virtual =
    rowHeight !== undefined && virtualizeAbove !== undefined && rows.length > virtualizeAbove;
  const scrollRef = useRef<HTMLElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight ?? 0,
    overscan: 8,
    enabled: virtual,
  });

  const items = virtual ? virtualizer.getVirtualItems() : rows.map((_, index) => ({ index }));
  const spaceBefore = virtual ? (items[0]?.index ?? 0) * (rowHeight ?? 0) : 0;
  const spaceAfter = virtual
    ? (rows.length - 1 - (items.at(-1)?.index ?? -1)) * (rowHeight ?? 0)
    : 0;

  return (
    <ScrollRegion
      ref={scrollRef}
      label={label}
      className={virtual ? "max-h-[70vh] overflow-auto" : undefined}
    >
      <table
        {...tableProps}
        aria-rowcount={virtual ? rows.length + 1 : undefined}
        className={cn("tnum w-full border-collapse text-sm", tableProps.className)}
      >
        <thead className="sticky top-0 z-10 bg-surface">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-rule">
              {group.headers.map((header) => {
                const { width, align } = header.column.columnDef.meta ?? {};
                const sorted = header.column.getIsSorted();
                const canSort = header.column.getCanSort();
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={
                      canSort
                        ? sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : "none"
                        : undefined
                    }
                    className={cn(
                      "px-2.5 font-medium whitespace-nowrap text-muted",
                      align === "right" ? "text-right" : "text-left",
                      width,
                    )}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-sm py-2 hover:text-ink",
                          sorted && "text-ink",
                        )}
                      >
                        <FlexRender header={header} />
                        <SortIcon sorted={sorted} />
                      </button>
                    ) : (
                      <span className="inline-block py-2">
                        <FlexRender header={header} />
                      </span>
                    )}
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
                aria-rowindex={virtual ? index + 2 : undefined}
                style={rowHeight === undefined ? undefined : { height: rowHeight }}
                className="border-b border-rule last:border-b-0"
              >
                {row.getAllCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={cn(
                      "px-2.5 whitespace-nowrap",
                      rowHeight === undefined ? "py-[11px]" : "overflow-hidden",
                      cell.column.columnDef.meta?.align === "right" && "text-right",
                    )}
                  >
                    <FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            );
          })}
          {spaceAfter > 0 && <tr aria-hidden style={{ height: spaceAfter }} />}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
