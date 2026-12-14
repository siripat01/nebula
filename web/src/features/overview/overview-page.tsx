import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";
import { useProject } from "@/lib/project";
import { livePolling } from "@/query";
import { isLive } from "./live-workloads";
import { overviewQueries } from "./queries";
import { RunningTable } from "./running-table";
import { SpendMeter } from "./spend-meter";
import { TopologyMap } from "./topology-map";

/** Wall clock that ticks every second, so "Updated 4 s ago" stays true between refetches. */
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

function OverviewBody({ project }: { project: string }) {
  const queries = overviewQueries(project);
  const spend = useSuspenseQuery({ ...queries.spend, ...livePolling });
  const clusters = useSuspenseQuery({ ...queries.clusters, ...livePolling });
  const workloads = useSuspenseQuery({ ...queries.workloads, ...livePolling });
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
        <section
          aria-labelledby="running-title"
          className="rounded-lg border border-rule bg-surface px-5 pt-3.5 pb-2"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="running-title" className="font-display text-base font-semibold">
              Running now
            </h2>
            <span className="text-[13px] text-muted">
              {live.length} {live.length === 1 ? "workload" : "workloads"}, sorted by cost
            </span>
          </div>
          {live.length === 0 ? (
            <div className="py-4">
              <EmptyState
                title="Nothing is running"
                description="Deploy a model and it shows up here with its cost."
                action={newDeployment}
              />
            </div>
          ) : (
            <RunningTable workloads={live} clusters={clusters.data.items} />
          )}
        </section>
      </div>
    </>
  );
}

export function OverviewPage() {
  const project = useProject();
  if (!project) {
    return (
      <>
        <PageHeader title="Overview" />
        <div className="mt-6">
          <EmptyState
            title="No projects yet"
            description="Create a project to see its spend and workloads."
          />
        </div>
      </>
    );
  }
  return <OverviewBody project={project} />;
}
