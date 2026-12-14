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

/** The statuses the list shows and filters by: the contract's phases plus the one the UI derives. */
export const PHASES = [
  "Ready",
  "ScaledToZero",
  "Scaling",
  "Pending",
  "Failed",
] as const satisfies readonly DisplayPhase[];
export const CLOUDS = ["gcp", "aws"] as const satisfies readonly Cloud[];

// A new phase or cloud in openapi.yaml fails typecheck here until the filter lists it.
type Unlisted =
  Exclude<DeploymentPhase, (typeof PHASES)[number]> | Exclude<Cloud, (typeof CLOUDS)[number]>;
const _filtersCoverTheContract: [Unlisted] extends [never] ? true : never = true;
void _filtersCoverTheContract;

/**
 * The list's view state lives in the URL, so a shared link restores it. A value that is not
 * valid (an old link, a typo) falls back to "not set" instead of breaking the page.
 */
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
