import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import type { SortingState } from "@tanstack/react-table";
import { Rocket, SearchX } from "lucide-react";
import type { Deployment } from "@/api/gen/types.gen";
import { deploymentsQuery } from "@/api/queries";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { useProject } from "@/lib/project";
import { clouds, deploymentPhase, phaseTone } from "@/lib/registries";
import { DeploymentsTable } from "./deployments-table";
import { CLOUDS, DEFAULT_SORT, isSortKey, PHASES } from "./search";

const route = getRouteApi("/_project/deployments/");

const newDeployment = (
  <Button asChild>
    <Link to="/deployments/new" search={(prev) => ({ project: prev.project })}>
      New deployment
    </Link>
  </Button>
);

function Filters({ deployments }: { deployments: readonly Deployment[] }) {
  const { status, cloud } = route.useSearch();
  const navigate = route.useNavigate();
  const matchesCloud = (d: Deployment) => !cloud || d.cloud === cloud;
  const matchesStatus = (d: Deployment) => !status || deploymentPhase(d) === status;
  const inCloud = deployments.filter(matchesCloud);
  const withStatus = deployments.filter(matchesStatus);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Segmented
        label="Status"
        value={status}
        options={[
          { value: undefined, label: "All", count: inCloud.length },
          ...PHASES.map((phase) => ({
            value: phase,
            label: phaseTone[phase].label,
            count: inCloud.filter((d) => deploymentPhase(d) === phase).length,
          })),
        ]}
        onValueChange={(next) =>
          navigate({ search: (prev) => ({ ...prev, status: next }), replace: true })
        }
      />
      <Segmented
        label="Cloud"
        value={cloud}
        options={[
          { value: undefined, label: "All", count: withStatus.length },
          ...CLOUDS.map((c) => ({
            value: c,
            label: clouds[c].label,
            count: withStatus.filter((d) => d.cloud === c).length,
          })),
        ]}
        onValueChange={(next) =>
          navigate({ search: (prev) => ({ ...prev, cloud: next }), replace: true })
        }
      />
    </div>
  );
}

export function DeploymentsPage() {
  const project = useProject();
  const { data } = useSuspenseQuery(deploymentsQuery(project));
  const { sort, dir, status, cloud } = route.useSearch();
  const navigate = route.useNavigate();

  const all = data.items;
  const shown = all.filter(
    (d) => (!status || deploymentPhase(d) === status) && (!cloud || d.cloud === cloud),
  );
  const filtered = status !== undefined || cloud !== undefined;
  const sorting: SortingState = [
    { id: sort ?? DEFAULT_SORT.key, desc: (dir ?? DEFAULT_SORT.dir) === "desc" },
  ];

  const body =
    all.length === 0 ? (
      <EmptyState
        icon={Rocket}
        title="No deployments yet"
        description="Deploy a model to serve it from your clusters."
        action={newDeployment}
      />
    ) : (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <Filters deployments={all} />
          <p role="status" className="text-[13px] text-muted">
            {filtered
              ? `${shown.length} of ${all.length} deployments`
              : `${all.length} deployments`}
          </p>
        </div>
        {shown.length === 0 ? (
          <div className="py-4">
            <EmptyState
              icon={SearchX}
              title="No deployments match these filters"
              action={
                <Button
                  variant="outline"
                  onClick={() =>
                    navigate({
                      search: (prev) => ({ ...prev, status: undefined, cloud: undefined }),
                      replace: true,
                    })
                  }
                >
                  Clear filters
                </Button>
              }
            />
          </div>
        ) : (
          <DeploymentsTable
            deployments={shown}
            sorting={sorting}
            onSortingChange={(next) => {
              const first = next[0];
              if (!first || !isSortKey(first.id)) return;
              const key = first.id;
              navigate({
                search: (prev) => ({
                  ...prev,
                  sort: key === DEFAULT_SORT.key && !first.desc ? undefined : key,
                  dir: first.desc ? "desc" : "asc",
                }),
                replace: true,
              });
            }}
          />
        )}
        {data.nextCursor !== null && (
          <p className="py-3 text-[13px] text-muted">Showing the first {all.length} deployments.</p>
        )}
      </Panel>
    );

  return (
    <>
      <PageHeader
        title="Deployments"
        subtitle="Models served from your clusters"
        action={newDeployment}
      />
      <div className="mt-6">{body}</div>
    </>
  );
}
