import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod/mini";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

const searchSchema = z.object({
  tab: z.catch(z.enum(["summary", "metrics", "playground"]), "summary"),
});

export const Route = createFileRoute("/deployments/$name")({
  validateSearch: searchSchema,
  component: DeploymentDetail,
});

function DeploymentDetail() {
  const { name } = Route.useParams();
  const { tab } = Route.useSearch();
  return (
    <>
      <PageHeader title={name} subtitle={`Deployment, ${tab} tab`} />
      <div className="mt-6">
        <EmptyState title="The deployment detail is coming next" />
      </div>
    </>
  );
}
