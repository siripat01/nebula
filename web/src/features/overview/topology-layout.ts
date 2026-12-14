import type { Cluster, Workload } from "@/api/gen/types.gen";
import { formatDuration, formatUsd } from "@/lib/format";
import { clouds, phaseTone, type Tone } from "@/lib/registries";
import { isLive } from "./live-workloads";

/** The map draws one hub and up to this many spokes; more falls back to the table. */
export const MAX_MAP_SPOKES = 4;

// Geometry in SVG user units, taken from prototype/directions/hybrid.html.
const PAD = 8;
const HUB = { x: 40, width: 195, height: 110 };
const SPOKE = { x: 430, width: 390, height: 128, gap: 62 };
const CHIP = {
  height: 30,
  gap: 10,
  rowX: 20,
  rowWidth: 350,
  padX: 11,
  charWidth: 6.6,
  maxChars: 22,
};

export interface Chip {
  key: string;
  label: string;
  tone: Tone | "more";
  x: number;
  width: number;
}

export interface SpokeNode {
  cluster: Cluster;
  top: number;
  title: string;
  stats: string;
  chips: Chip[];
  workloadCount: number;
  queue: string;
  /** Present when the spoke has not pulled from the hub recently. */
  disconnected: boolean;
  edge: string;
}

export interface Topology {
  height: number;
  hub: { cluster: Cluster | undefined; top: number };
  spokes: SpokeNode[];
  hubGeometry: typeof HUB;
  spokeGeometry: typeof SPOKE;
}

const truncate = (text: string) =>
  text.length > CHIP.maxChars ? `${text.slice(0, CHIP.maxChars - 1)}…` : text;

function chipSuffix(w: Workload): string {
  switch (w.status.phase) {
    case "Idle":
      return "idle";
    case "Failed":
      return "failed";
    case "Pending":
      return "pending";
    case "Running":
    case "Succeeded":
      return `${w.gpus.count} GPU`;
  }
}

const chipWidth = (label: string) => CHIP.padX * 2 + label.length * CHIP.charWidth;

/** One row of workload chips, most expensive first. What does not fit becomes one "+N more" chip. */
export function layoutChips(workloads: readonly Workload[]): Chip[] {
  const sorted = [...workloads].sort((a, b) => b.usdPerHour - a.usdPerHour);
  const items = sorted.map((w) => {
    const label = `${truncate(w.name)} · ${chipSuffix(w)}`;
    return { key: w.name, label, tone: phaseTone[w.status.phase].tone, width: chipWidth(label) };
  });
  const limit = CHIP.rowX + CHIP.rowWidth;
  const total = items.reduce((sum, item) => sum + item.width + CHIP.gap, CHIP.rowX) - CHIP.gap;

  const chips: Chip[] = [];
  let x = CHIP.rowX;
  for (const [i, item] of items.entries()) {
    const hidden = items.length - i;
    const more = chipWidth(`+${hidden} more`);
    const fits = total <= limit || x + item.width + CHIP.gap + more <= limit;
    if (!fits) {
      const label = `+${hidden} more`;
      chips.push({ key: "more", label, tone: "more", x, width: more });
      return chips;
    }
    chips.push({ ...item, x });
    x += item.width + CHIP.gap;
  }
  return chips;
}

function queueLine(cluster: Cluster): string {
  if (!cluster.connected) return "Not pulling work from the hub";
  const { waiting, reason } = cluster.queue;
  if (waiting === 0) return "Nothing waiting";
  const noun = waiting === 1 ? "run" : "runs";
  return reason ? `${waiting} ${noun} ${reason}` : `${waiting} ${noun} waiting`;
}

/** Lays out Cluster[] as a hub on the left and spokes stacked on the right. */
export function layoutTopology(
  clusters: readonly Cluster[],
  workloads: readonly Workload[],
  now: number,
): Topology {
  const hub = clusters.find((c) => c.role === "hub");
  const spokes = clusters.filter((c) => c.role === "spoke");
  const count = Math.max(spokes.length, 1);
  const height = PAD * 2 + count * SPOKE.height + (count - 1) * SPOKE.gap;
  const hubTop = height / 2 - HUB.height / 2;
  const hubMid = hubTop + HUB.height / 2;
  const cloudCounts = new Map<string, number>();
  for (const s of spokes) cloudCounts.set(s.cloud, (cloudCounts.get(s.cloud) ?? 0) + 1);

  const nodes = spokes.map((cluster, i): SpokeNode => {
    const top = PAD + i * (SPOKE.height + SPOKE.gap);
    const mid = top + SPOKE.height / 2;
    const sameCloud = (cloudCounts.get(cluster.cloud) ?? 0) > 1;
    const title = `${clouds[cluster.cloud].label} spoke${sameCloud ? ` ${cluster.region}` : ""}`;
    const disconnected = !cluster.connected;
    const seen = formatDuration((now - Date.parse(cluster.lastSeen)) / 1000);
    const live = workloads.filter((w) => w.cluster === cluster.name && isLive(w));
    return {
      cluster,
      top,
      title,
      disconnected,
      stats: disconnected
        ? `Disconnected, last seen ${seen} ago`
        : `${cluster.gpus.busy} of ${cluster.gpus.total} GPUs busy · ${formatUsd(cluster.usdPerHour, { perHour: true })}`,
      chips: layoutChips(live),
      workloadCount: live.length,
      queue: queueLine(cluster),
      edge: `M${HUB.x + HUB.width} ${hubMid} C 330 ${hubMid}, 330 ${mid}, ${SPOKE.x} ${mid}`,
    };
  });

  return {
    height,
    hub: { cluster: hub, top: hubTop },
    spokes: nodes,
    hubGeometry: HUB,
    spokeGeometry: SPOKE,
  };
}

/** What a screen reader hears for the map; the table view carries the same facts. */
export function describeTopology(topology: Topology): string {
  const hub = topology.hub.cluster;
  const head = hub ? `Hub ${hub.name}` : "No hub";
  const spokes = topology.spokes.map(
    (s) =>
      `${s.cluster.name}: ${s.stats}, ${s.workloadCount} ${s.workloadCount === 1 ? "workload" : "workloads"}, ${s.queue}`,
  );
  return `${head}, with ${topology.spokes.length} ${topology.spokes.length === 1 ? "spoke" : "spokes"}. ${spokes.join(". ")}`;
}
