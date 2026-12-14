import { createFileRoute } from "@tanstack/react-router";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { PageHeader } from "@/components/page-header";
import { DeploymentsPage } from "@/features/deployments/deployments-page";
import { ListSkeleton } from "@/features/deployments/list-skeleton";
import { deploymentsQuery } from "@/features/deployments/queries";
import { deploymentsSearch } from "@/features/deployments/search";
import { loadQuery } from "@/query";

export const Route = createFileRoute("/deployments/")({
  validateSearch: deploymentsSearch,
  loaderDeps: ({ search }) => ({ project: search.project }),
  loader: async ({ context: { queryClient }, deps: { project } }) => {
    if (project) await loadQuery(queryClient, deploymentsQuery(project));
    else await loadQuery(queryClient, listProjectsOptions());
  },
  pendingMs: 150,
  pendingComponent: () => (
    <>
      <PageHeader title="Deployments" subtitle="Models served from your clusters" />
      <ListSkeleton />
    </>
  ),
  component: DeploymentsPage,
});
