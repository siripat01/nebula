import * as z from "zod/mini";
import type { Cloud, Deployment, DeploymentPhase } from "@/api/gen/types.gen";
import { type DisplayPhase, deploymentPhase } from "@/lib/registries";

export const SORT_KEYS = [
  "name",
  "model",
  "cloud",
  "replicas",
  "status",
  "rps",
  "ttft",
  "burn",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const isSortKey = (id: string): id is SortKey => SORT_KEYS.some((key) => key === id);

export const PHASES = [
  "Ready",
  "ScaledToZero",
  "Scaling",
  "Pending",
  "Failed",
] as const satisfies readonly DisplayPhase[];
export const CLOUDS = ["gcp", "aws", "local"] as const satisfies readonly Cloud[];

type Unlisted =
  Exclude<DeploymentPhase, (typeof PHASES)[number]> | Exclude<Cloud, (typeof CLOUDS)[number]>;
const _filtersCoverTheContract: [Unlisted] extends [never] ? true : never = true;
void _filtersCoverTheContract;

export const deploymentsSearch = z.object({
  sort: z.catch(z.optional(z.enum(SORT_KEYS)), undefined),
  dir: z.catch(z.optional(z.enum(["asc", "desc"])), undefined),
  status: z.catch(z.optional(z.enum(PHASES)), undefined),
  cloud: z.catch(z.optional(z.enum(CLOUDS)), undefined),
});

export type DeploymentsSearch = z.infer<typeof deploymentsSearch>;

export const DEFAULT_SORT = { key: "name", dir: "asc" } as const satisfies {
  key: SortKey;
  dir: "asc" | "desc";
};

type FacetRow = Pick<Deployment, "status" | "replicas" | "cloud">;
export type FacetPhase = (typeof PHASES)[number];

export interface Facets<T> {
  shown: T[];
  statusCounts: Record<FacetPhase | "all", number>;
  cloudCounts: Record<Cloud | "all", number>;
}

// Each filter's counts respect the other filter, not itself, so a segment shows what choosing it
// would leave.
export function facet<T extends FacetRow>(
  all: readonly T[],
  { status, cloud }: Pick<DeploymentsSearch, "status" | "cloud">,
): Facets<T> {
  const inCloud = all.filter((d) => !cloud || d.cloud === cloud);
  const withStatus = all.filter((d) => !status || deploymentPhase(d) === status);
  return {
    shown: inCloud.filter((d) => !status || deploymentPhase(d) === status),
    statusCounts: {
      all: inCloud.length,
      ...countBy(PHASES, inCloud, deploymentPhase),
    },
    cloudCounts: {
      all: withStatus.length,
      ...countBy(CLOUDS, withStatus, (d) => d.cloud),
    },
  };
}

function countBy<K extends string, T>(
  keys: readonly K[],
  rows: readonly T[],
  keyOf: (row: T) => string,
): Record<K, number> {
  return Object.fromEntries(
    keys.map((key) => [key, rows.filter((row) => keyOf(row) === key).length]),
  ) as Record<K, number>;
}
