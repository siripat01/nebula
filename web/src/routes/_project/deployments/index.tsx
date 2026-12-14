import { createFileRoute } from "@tanstack/react-router";
import { deploymentsQuery } from "@/api/queries";
import { PageHeader } from "@/components/page-header";
import { DeploymentsPage } from "@/features/deployments/deployments-page";
import { ListSkeleton } from "@/features/deployments/list-skeleton";
import { deploymentsSearch } from "@/features/deployments/search";
import { loadQuery } from "@/query";

export const Route = createFileRoute("/_project/deployments/")({
  validateSearch: deploymentsSearch,
  loaderDeps: ({ search }) => ({ project: search.project }),
  loader: ({ context: { queryClient, project } }) =>
    loadQuery(queryClient, deploymentsQuery(project)),
  pendingMs: 150,
  pendingComponent: () => (
    <>
      <PageHeader title="Deployments" subtitle="Models served from your clusters" />
      <ListSkeleton />
    </>
  ),
  component: DeploymentsPage,
});
