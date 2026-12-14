import { createFileRoute } from "@tanstack/react-router";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { PageHeader } from "@/components/page-header";
import { OverviewPage } from "@/features/overview/overview-page";
import { OverviewSkeleton } from "@/features/overview/overview-skeleton";
import { overviewQueries } from "@/features/overview/queries";
import { loadQuery } from "@/query";

export const Route = createFileRoute("/")({
  loaderDeps: ({ search }) => ({ project: search.project }),
  // Start every query the page reads at once; the page then reads them from the cache.
  loader: async ({ context: { queryClient }, deps: { project } }) => {
    if (!project) {
      // No project means the shell could not list them: surface that failure, or the empty state.
      await loadQuery(queryClient, listProjectsOptions());
      return;
    }
    const queries = overviewQueries(project);
    await Promise.all([
      loadQuery(queryClient, queries.spend),
      loadQuery(queryClient, queries.clusters),
      loadQuery(queryClient, queries.workloads),
    ]);
  },
  pendingMs: 150,
  pendingComponent: () => (
    <>
      <PageHeader title="Overview" />
      <OverviewSkeleton />
    </>
  ),
  component: OverviewPage,
});
