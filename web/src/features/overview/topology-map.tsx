import { useState } from "react";
import type { Cluster, Workload } from "@/api/gen/types.gen";
import { Button } from "@/components/ui/button";
import { clouds, type Tone } from "@/lib/registries";
import { cn } from "@/lib/utils";
import {
  type Chip,
  describeTopology,
  layoutTopology,
  MAX_MAP_SPOKES,
  type SpokeNode,
} from "./topology-layout";
import { TopologyTable } from "./topology-table";

const chipClass: Record<Tone | "more", { rect: string; text: string }> = {
  ok: { rect: "fill-ok-bg", text: "fill-ok-text" },
  warn: { rect: "fill-warn-bg", text: "fill-warn" },
  bad: { rect: "fill-bad-bg", text: "fill-bad" },
  neutral: { rect: "fill-rule", text: "fill-muted" },
  more: { rect: "fill-rule", text: "fill-muted" },
};

function ChipShape({ chip, y }: { chip: Chip; y: number }) {
  const { rect, text } = chipClass[chip.tone];
  return (
    <g>
      <rect x={chip.x} y={y} width={chip.width} height={30} rx={6} className={rect} />
      <text x={chip.x + 12} y={y + 20} className={text}>
        {chip.label}
      </text>
    </g>
  );
}

function SpokeCard({ node }: { node: SpokeNode }) {
  const { top, cluster, disconnected } = node;
  const x = 430;
  return (
    <g>
      <rect
        x={x}
        y={top}
        width={390}
        height={128}
        rx={12}
        className={cn("fill-canvas", disconnected ? "stroke-bad" : "stroke-rule")}
        strokeDasharray={disconnected ? "6 4" : undefined}
      />
      <circle
        cx={x + 22}
        cy={top + 26}
        r={5}
        className={cn(
          cluster.cloud === "gcp" ? "fill-gcp" : "fill-aws",
          disconnected && "opacity-40",
        )}
      />
      <text x={x + 34} y={top + 31} className="fill-ink font-display text-base font-semibold">
        {node.title}
      </text>
      <text
        x={x + 372}
        y={top + 31}
        textAnchor="end"
        className={disconnected ? "fill-bad font-medium" : "fill-muted"}
      >
        {node.stats}
      </text>
      {node.chips.map((chip) => (
        <ChipShape key={chip.key} chip={{ ...chip, x: chip.x + x }} y={top + 48} />
      ))}
      <rect x={x + 20} y={top + 86} width={350} height={28} rx={6} className="fill-surface" />
      <text x={x + 32} y={top + 105} className="fill-muted">
        {node.queue}
      </text>
    </g>
  );
}

interface TopologyMapProps {
  clusters: readonly Cluster[];
  workloads: readonly Workload[];
  /** Wall-clock time of the data, used for "last seen" so rendering stays pure. */
  now: number;
}

/** Hub on the left, spokes stacked on the right, with a table equivalent. */
export function TopologyMap({ clusters, workloads, now }: TopologyMapProps) {
  const [asTable, setAsTable] = useState(false);
  const topology = layoutTopology(clusters, workloads, now);
  const tooMany = topology.spokes.length > MAX_MAP_SPOKES;
  const table = asTable || tooMany;
  const { hub, hubGeometry } = topology;

  return (
    <section
      aria-labelledby="map-title"
      className="rounded-lg border border-rule bg-surface px-5 pt-3.5 pb-1.5"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id="map-title" className="font-display text-base font-semibold">
          Where things run
        </h2>
        <div className="flex items-center gap-3 text-[13px] text-muted">
          <span>Spokes pull work from the hub</span>
          {!tooMany && (
            <Button variant="outline" size="sm" onClick={() => setAsTable((on) => !on)}>
              {asTable ? "Show as map" : "Show as table"}
            </Button>
          )}
        </div>
      </div>
      {table ? (
        <div className="py-3">
          {tooMany && (
            <p className="mb-2 text-[13px] text-muted">
              With more than {MAX_MAP_SPOKES} spokes the map is shown as a table.
            </p>
          )}
          <TopologyTable clusters={clusters} now={now} />
        </div>
      ) : (
        <svg
          viewBox={`36 0 790 ${topology.height}`}
          role="img"
          aria-label={describeTopology(topology)}
          className="mx-auto block h-auto w-full max-w-[800px] font-sans text-sm"
        >
          <g fill="none" strokeWidth={2}>
            {topology.spokes.map((node) => (
              <path
                key={node.cluster.name}
                d={node.edge}
                className={cn(node.disconnected ? "stroke-bad/50" : "stroke-s3 flow")}
                strokeDasharray={node.disconnected ? "2 8" : undefined}
              />
            ))}
          </g>
          <rect
            x={hubGeometry.x}
            y={hub.top}
            width={hubGeometry.width}
            height={hubGeometry.height}
            rx={12}
            className="fill-ink"
          />
          <text
            x={hubGeometry.x + 20}
            y={hub.top + 32}
            className="fill-on-ink font-display text-base font-semibold"
          >
            Hub
          </text>
          <text x={hubGeometry.x + 20} y={hub.top + 54} className="fill-on-ink-dim">
            {hub.cluster
              ? `${clouds[hub.cluster.cloud].label} ${hub.cluster.region}`
              : "Not connected"}
          </text>
          <text x={hubGeometry.x + 20} y={hub.top + 86} className="fill-on-ink-soft">
            API, placement, cost
          </text>
          {topology.spokes.map((node) => (
            <SpokeCard key={node.cluster.name} node={node} />
          ))}
        </svg>
      )}
    </section>
  );
}
