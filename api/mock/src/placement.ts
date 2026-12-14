import type { Cluster, DeploymentSpec, Placement, PlacementCandidate } from "./gen";
import { gpusNeeded, POOL_USD_PER_GPU_HOUR, round4 } from "./store";

const round2 = (n: number) => Math.round(n * 100) / 100;
const QUEUE_WAIT_SECONDS = 600;

function candidateFor(cluster: Cluster, spec: DeploymentSpec): PlacementCandidate {
  const needed = gpusNeeded(spec);
  const free = cluster.gpus.total - cluster.gpus.busy;
  const usdPerHour = round4((POOL_USD_PER_GPU_HOUR[spec.pool]?.[cluster.cloud] ?? 0) * needed);
  const score = round2(1 / (1 + usdPerHour));
  const base = { cluster: cluster.name, pool: spec.pool, usdPerHour };

  if (!cluster.connected) {
    return {
      ...base,
      waitSeconds: 0,
      score: round2(score / 2),
      rejected: `Spoke is disconnected (last seen ${cluster.lastSeen})`,
    };
  }
  if (free < needed) {
    return {
      ...base,
      waitSeconds: QUEUE_WAIT_SECONDS,
      score: round2(score / 2),
      rejected: `Only ${free} of ${cluster.gpus.total} GPUs are free, ${needed} needed`,
    };
  }
  return { ...base, waitSeconds: 0, score };
}

/**
 * Dry-run placement: every spoke is a candidate; the cheapest connected spoke with
 * enough free GPUs wins. Returns null when no spoke qualifies.
 */
export function placeDeployment(
  clusters: readonly Cluster[],
  spec: DeploymentSpec,
): Placement | null {
  const candidates = clusters
    .filter((c) => c.role === "spoke")
    .map((c) => candidateFor(c, spec))
    .sort(
      (a, b) =>
        Number(a.rejected !== undefined) - Number(b.rejected !== undefined) ||
        a.usdPerHour - b.usdPerHour ||
        a.cluster.localeCompare(b.cluster),
    );
  const best = candidates[0];
  if (!best || best.rejected !== undefined) return null;
  return {
    chosen: {
      cluster: best.cluster,
      pool: best.pool,
      usdPerHour: best.usdPerHour,
      reason: `Cheapest connected spoke with free ${spec.pool} GPUs and no wait`,
    },
    candidates,
  };
}
