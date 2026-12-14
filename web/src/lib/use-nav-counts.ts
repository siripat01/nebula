import { useQuery } from "@tanstack/react-query";
import { listDeploymentsOptions, listWorkloadsOptions } from "@/api/gen/@tanstack/react-query.gen";
import type { WorkloadKind, WorkloadPhase } from "@/api/gen/types.gen";
import { livePolling } from "@/query";

export interface NavCounts {
  deployments?: number;
  training?: number;
  workspaces?: number;
}

const LIVE: ReadonlySet<WorkloadPhase> = new Set(["Running", "Pending", "Idle"]);

/** Live counts for the sidebar. A failed query leaves its count undefined; the shell shows none. */
export function useNavCounts(project: string | undefined): NavCounts {
  const path = { project: project ?? "" };
  const enabled = project !== undefined;
  const workloads = useQuery({ ...listWorkloadsOptions({ path }), ...livePolling, enabled });
  const deployments = useQuery({ ...listDeploymentsOptions({ path }), ...livePolling, enabled });

  const count = (kind: WorkloadKind) =>
    workloads.data?.items.filter((w) => w.kind === kind && LIVE.has(w.status.phase)).length;

  return {
    deployments: deployments.data?.items.length,
    training: count("TrainingRun"),
    workspaces: count("Workspace"),
  };
}
