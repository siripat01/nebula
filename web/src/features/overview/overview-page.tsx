import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Cpu } from "lucide-react";
import { useEffect, useState } from "react";
import { clustersQuery, spendQuery, workloadsQuery } from "@/api/queries";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";
import { useProject } from "@/lib/project";
import { isLive } from "@/lib/registries";
import { RunningTable } from "./running-table";
import { SpendMeter } from "./spend-meter";
import { TopologyMap } from "./topology-map";

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const newDeployment = (
  <Button asChild>
    <Link to="/deployments/new" search={(prev) => ({ project: prev.project })}>
      New deployment
    </Link>
  </Button>
);

export function OverviewPage() {
  const project = useProject();
  const spend = useSuspenseQuery(spendQuery(project));
  const clusters = useSuspenseQuery(clustersQuery());
  const workloads = useSuspenseQuery(workloadsQuery(project));
  const updatedAt = Math.max(spend.dataUpdatedAt, clusters.dataUpdatedAt, workloads.dataUpdatedAt);
  const now = useNow();
  const age = Math.max(0, Math.round((now - updatedAt) / 1_000));
  const live = workloads.data.items.filter(isLive);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={`Updated ${formatDuration(age)} ago`}
        action={newDeployment}
      />
      <div className="mt-[22px] space-y-4">
        <SpendMeter spend={spend.data} />
        <TopologyMap
          clusters={clusters.data.items}
          workloads={workloads.data.items}
          now={clusters.dataUpdatedAt}
        />
        <Panel
          title="Running now"
          meta={`${live.length} ${live.length === 1 ? "workload" : "workloads"}, sorted by cost`}
        >
          {live.length === 0 ? (
            <EmptyState
              icon={Cpu}
              title="Nothing is running"
              description="Deploy a model and it shows up here with its cost."
              action={newDeployment}
            />
          ) : (
            <RunningTable workloads={live} clusters={clusters.data.items} />
          )}
        </Panel>
      </div>
    </>
  );
}
