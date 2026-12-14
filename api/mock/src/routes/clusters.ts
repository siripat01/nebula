import { Hono } from "hono";
import type { Deps } from "../deps";
import { clusterOf } from "../derive";
import type { ClusterList } from "../gen";
import { fnv1a } from "../hash";
import { paginate } from "../page";
import type { ClusterRecord } from "../store";

/** A connected spoke has pulled from the hub within the last few seconds. */
function withLiveLastSeen(cluster: ClusterRecord, now: number): ClusterRecord {
  if (!cluster.connected) return cluster;
  const secondsAgo = fnv1a(cluster.name) % 4;
  return { ...cluster, lastSeen: new Date(now - secondsAgo * 1000).toISOString() };
}

export const clusterRoutes = ({ store, now }: Deps) =>
  new Hono().get("/clusters", (c) => {
    const all = store.clusters.map((cl) => clusterOf(store, withLiveLastSeen(cl, now())));
    return c.json(paginate(all, c.req.query()) satisfies ClusterList);
  });
