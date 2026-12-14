import { createFileRoute } from "@tanstack/react-router";
import { clustersQuery, spendQuery, workloadsQuery } from "@/api/queries";
import { PageHeader } from "@/components/page-header";
import { OverviewPage } from "@/features/overview/overview-page";
import { OverviewSkeleton } from "@/features/overview/overview-skeleton";
import { loadQuery } from "@/query";

export const Route = createFileRoute("/_project/")({
  loaderDeps: ({ search }) => ({ project: search.project }),
  // Start every query the page reads at once; the page then reads them from the cache.
  loader: async ({ context: { queryClient, project } }) => {
    await Promise.all([
      loadQuery(queryClient, spendQuery(project)),
      loadQuery(queryClient, clustersQuery()),
      loadQuery(queryClient, workloadsQuery(project)),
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
