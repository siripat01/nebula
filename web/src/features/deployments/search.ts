import * as z from "zod/mini";
import type { Cloud, DeploymentPhase } from "@/api/gen/types.gen";
import type { DisplayPhase } from "@/lib/registries";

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
