import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod/mini";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { DeploymentError, DeploymentPage } from "@/features/deployments/deployment-page";
import { loadMetricsPanel, metricsQueries } from "@/features/deployments/metric-queries";
import { deploymentQuery } from "@/features/deployments/queries";
import { loadQuery } from "@/query";

const searchSchema = z.object({
  tab: z.catch(z.enum(["summary", "metrics", "playground"]), "summary"),
});

export const Route = createFileRoute("/deployments/$name")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ project: search.project, tab: search.tab }),
  loader: async ({ context: { queryClient }, deps: { project, tab }, params: { name } }) => {
    if (!project) {
      await loadQuery(queryClient, listProjectsOptions());
      return;
    }
    // Everything the tab needs starts at once, including the chart code.
    const pending: Promise<unknown>[] = [loadQuery(queryClient, deploymentQuery(project, name))];
    if (tab === "metrics") {
      pending.push(loadMetricsPanel());
      for (const options of metricsQueries({ project, name })) {
        pending.push(loadQuery(queryClient, options));
      }
    }
    await Promise.all(pending);
  },
  pendingMs: 150,
  pendingComponent: () => (
    <>
      <PageHeader title="Deployment" />
      <Skeleton
        role="status"
        aria-label="Loading deployment"
        className="mt-6 h-[300px] rounded-lg"
      />
    </>
  ),
  errorComponent: DeploymentError,
  component: DeploymentPage,
});
