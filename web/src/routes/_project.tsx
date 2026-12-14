import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";
import { projectsQuery } from "@/api/queries";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { loadQuery } from "@/query";

/**
 * Every page works in one project. This layout settles which before any page loads and puts it
 * in the route context as a `string`, so pages and loaders never handle "no project".
 */
export const Route = createFileRoute("/_project")({
  beforeLoad: async ({ context, search, location }) => {
    if (search.project) return { project: search.project };
    // A failed list throws to the route's error state, where the user can retry.
    const projects = await loadQuery(context.queryClient, projectsQuery());
    const first = projects.items[0]?.name;
    if (!first) throw notFound();
    throw redirect({
      to: location.pathname,
      search: { ...location.search, project: first },
      replace: true,
    });
  },
  notFoundComponent: NoProjects,
  component: Outlet,
});

function NoProjects() {
  return (
    <>
      <PageHeader title="Projects" />
      <div className="mt-6">
        <EmptyState
          title="No projects yet"
          description="Create a project to see its spend, deployments and workloads."
        />
      </div>
    </>
  );
}
