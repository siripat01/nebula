import { useQuery } from "@tanstack/react-query";
import type { WorkloadKind } from "@/api/gen/types.gen";
import { deploymentsQuery, workloadsQuery } from "@/api/queries";
import { isLive } from "@/lib/registries";

export interface NavCounts {
  deployments?: number;
  training?: number;
  workspaces?: number;
}

/** Live counts for the sidebar. A failed query leaves its count undefined; the shell shows none. */
export function useNavCounts(project: string | undefined): NavCounts {
  const enabled = project !== undefined;
  const workloads = useQuery({ ...workloadsQuery(project ?? ""), enabled });
  const deployments = useQuery({ ...deploymentsQuery(project ?? ""), enabled });

  const count = (kind: WorkloadKind) =>
    workloads.data?.items.filter((w) => w.kind === kind && isLive(w)).length;

  return {
    deployments: deployments.data?.items.length,
    training: count("TrainingRun"),
    workspaces: count("Workspace"),
  };
}
