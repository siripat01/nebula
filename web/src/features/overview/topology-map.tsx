import { useState } from "react";
import type { Cluster, Workload } from "@/api/gen/types.gen";
import { Button } from "@/components/ui/button";
import { clouds, type Tone } from "@/lib/registries";
import { cn } from "@/lib/utils";
import {
  describeTopology,
  layoutTopology,
  MAX_MAP_SPOKES,
  type PlacedChip,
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

function ChipShape({ chip }: { chip: PlacedChip }) {
  const { rect, text } = chipClass[chip.tone];
  return (
    <g>
      <rect x={chip.x} y={chip.y} width={chip.width} height={chip.height} rx={6} className={rect} />
      <text x={chip.textX} y={chip.textY} className={text}>
        {chip.label}
      </text>
    </g>
  );
}

function SpokeCard({ node }: { node: SpokeNode }) {
  const { top, cluster, disconnected, frame } = node;
  return (
    <g>
      <rect
        x={frame.x}
        y={top}
        width={frame.width}
        height={frame.height}
        rx={12}
        className={cn("fill-canvas", disconnected ? "stroke-bad" : "stroke-rule")}
        strokeDasharray={disconnected ? "6 4" : undefined}
      />
      <circle
        cx={frame.dot.x}
        cy={frame.dot.y}
        r={5}
        style={{ fill: clouds[cluster.cloud].colorVar }}
        className={cn(disconnected && "opacity-40")}
      />
      <text
        x={frame.title.x}
        y={frame.title.y}
        className="fill-ink font-display text-base font-semibold"
      >
        {node.title}
      </text>
      <text
        x={frame.stats.x}
        y={frame.stats.y}
        textAnchor="end"
        className={disconnected ? "fill-bad font-medium" : "fill-muted"}
      >
        {node.stats}
      </text>
      {node.chips.map((chip) => (
        <ChipShape key={chip.key} chip={chip} />
      ))}
      <rect
        x={frame.queueBox.x}
        y={frame.queueBox.y}
        width={frame.queueBox.width}
        height={frame.queueBox.height}
        rx={6}
        className="fill-surface"
      />
      <text x={frame.queueText.x} y={frame.queueText.y} className="fill-muted">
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
  const { hub } = topology;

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
            x={hub.frame.x}
            y={hub.top}
            width={hub.frame.width}
            height={hub.frame.height}
            rx={12}
            className="fill-ink"
          />
          <text
            x={hub.title.x}
            y={hub.title.y}
            className="fill-on-ink font-display text-base font-semibold"
          >
            {hub.title.text}
          </text>
          <text x={hub.region.x} y={hub.region.y} className="fill-on-ink-dim">
            {hub.region.text}
          </text>
          <text x={hub.note.x} y={hub.note.y} className="fill-on-ink-soft">
            {hub.note.text}
          </text>
          {topology.spokes.map((node) => (
            <SpokeCard key={node.cluster.name} node={node} />
          ))}
        </svg>
      )}
    </section>
  );
}
