import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import type { SortingState } from "@tanstack/react-table";
import { listDeploymentsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useProject } from "@/lib/project";
import { clouds, phaseTone } from "@/lib/registries";
import { livePolling } from "@/query";
import { DeploymentsTable } from "./deployments-table";
import { CLOUDS, DEFAULT_SORT, isSortKey, PHASES } from "./search";

const route = getRouteApi("/deployments/");

/** The list asks for the contract's largest page, so filtering and sorting see every row in M1. */
export const LIST_LIMIT = 500;

export const deploymentsQuery = (project: string) =>
  listDeploymentsOptions({ path: { project }, query: { limit: LIST_LIMIT } });

const newDeployment = (
  <Button asChild>
    <Link to="/deployments/new" search={(prev) => ({ project: prev.project })}>
      New deployment
    </Link>
  </Button>
);

function Filters() {
  const { status, cloud } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-2 text-sm text-muted">
        <label htmlFor="filter-status">Status</label>
        <NativeSelect
          id="filter-status"
          value={status ?? ""}
          onChange={(e) => {
            const next = PHASES.find((p) => p === e.target.value);
            navigate({ search: (prev) => ({ ...prev, status: next }), replace: true });
          }}
        >
          <option value="">All statuses</option>
          {PHASES.map((phase) => (
            <option key={phase} value={phase}>
              {phaseTone[phase].label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted">
        <label htmlFor="filter-cloud">Cloud</label>
        <NativeSelect
          id="filter-cloud"
          value={cloud ?? ""}
          onChange={(e) => {
            const next = CLOUDS.find((c) => c === e.target.value);
            navigate({ search: (prev) => ({ ...prev, cloud: next }), replace: true });
          }}
        >
          <option value="">All clouds</option>
          {CLOUDS.map((c) => (
            <option key={c} value={c}>
              {clouds[c].label}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

function DeploymentsBody({ project }: { project: string }) {
  const { data } = useSuspenseQuery({ ...deploymentsQuery(project), ...livePolling });
  const { sort, dir, status, cloud } = route.useSearch();
  const navigate = route.useNavigate();

  const all = data.items;
  const shown = all.filter(
    (d) => (!status || d.status.phase === status) && (!cloud || d.cloud === cloud),
  );
  const filtered = status !== undefined || cloud !== undefined;
  const sorting: SortingState = [
    { id: sort ?? DEFAULT_SORT.key, desc: (dir ?? DEFAULT_SORT.dir) === "desc" },
  ];

  if (all.length === 0) {
    return (
      <EmptyState
        title="No deployments yet"
        description="Deploy a model to serve it from your clusters."
        action={newDeployment}
      />
    );
  }

  return (
    <section className="rounded-lg border border-rule bg-surface px-5 pt-4 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <Filters />
        <p role="status" className="text-[13px] text-muted">
          {filtered ? `${shown.length} of ${all.length} deployments` : `${all.length} deployments`}
        </p>
      </div>
      {shown.length === 0 ? (
        <div className="py-4">
          <EmptyState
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
    </section>
  );
}

export function DeploymentsPage() {
  const project = useProject();
  return (
    <>
      <PageHeader
        title="Deployments"
        subtitle="Models served from your clusters"
        action={newDeployment}
      />
      <div className="mt-6">
        {project ? (
          <DeploymentsBody project={project} />
        ) : (
          <EmptyState
            title="No projects yet"
            description="Create a project to see its deployments."
          />
        )}
      </div>
    </>
  );
}
