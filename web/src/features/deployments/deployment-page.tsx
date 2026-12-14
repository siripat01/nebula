import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProblemState } from "@/components/problem-state";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toProblem } from "@/lib/problem";
import { useProject } from "@/lib/project";
import { deploymentPhase } from "@/lib/registries";
import { livePolling } from "@/query";
import { loadMetricsPanel } from "./metric-queries";
import { Playground } from "./playground/playground";
import { deploymentQuery } from "./queries";
import { SummaryTab } from "./summary-tab";

const route = getRouteApi("/deployments/$name");

const MetricsPanel = lazy(() => loadMetricsPanel().then((m) => ({ default: m.MetricsPanel })));

const TABS = [
  { tab: "summary", label: "Summary" },
  { tab: "metrics", label: "Metrics" },
  { tab: "playground", label: "Playground" },
] as const;

function TabNav({ current }: { current: string }) {
  return (
    <nav aria-label="Deployment sections" className="mt-5 flex gap-1 border-b border-rule">
      {TABS.map(({ tab, label }) => (
        <Link
          key={tab}
          from="/deployments/$name"
          to="."
          search={(prev) => ({ ...prev, tab })}
          replace
          aria-current={current === tab ? "page" : undefined}
          className="-mb-px rounded-t-sm border-b-2 border-transparent px-3.5 py-2 text-sm text-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:font-medium aria-[current=page]:text-ink"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function DeploymentBody({ project, name }: { project: string; name: string }) {
  const { tab } = route.useSearch();
  const { data: deployment } = useSuspenseQuery({
    ...deploymentQuery(project, name),
    ...livePolling,
  });

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm">
        <Link
          to="/deployments"
          search={(prev) => ({ project: prev.project })}
          className="text-muted underline-offset-2 hover:text-ink hover:underline"
        >
          Deployments
        </Link>
      </nav>
      <PageHeader
        title={deployment.name}
        subtitle={deployment.status.message}
        action={<StatusPill phase={deploymentPhase(deployment)} />}
      />
      <TabNav current={tab} />
      <div className="mt-5">
        {tab === "summary" && <SummaryTab deployment={deployment} />}
        {tab === "metrics" && (
          <Suspense fallback={<MetricsSkeleton />}>
            <MetricsPanel deployment={deployment} project={project} />
          </Suspense>
        )}
        {tab === "playground" && <Playground deployment={deployment} project={project} />}
      </div>
    </>
  );
}

function MetricsSkeleton() {
  return (
    <div role="status" aria-label="Loading metrics" className="grid gap-4 md:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[252px] rounded-lg" />
      ))}
    </div>
  );
}

export function DeploymentPage() {
  const project = useProject();
  const { name } = route.useParams();
  if (!project) {
    return (
      <>
        <PageHeader title={name} />
        <div className="mt-6">
          <EmptyState
            title="No project selected"
            description="Pick a project to see this deployment."
          />
        </div>
      </>
    );
  }
  return <DeploymentBody project={project} name={name} />;
}

/** A missing deployment gets a way back to the list as well as the problem's own words. */
export function DeploymentError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <div className="space-y-4">
      <ProblemState problem={toProblem(error)} onRetry={() => router.invalidate()} />
      <Button asChild variant="outline">
        <Link to="/deployments" search={(prev) => ({ project: prev.project })}>
          Back to deployments
        </Link>
      </Button>
    </div>
  );
}
