import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/deployments/new")({ component: NewDeployment });

function NewDeployment() {
  return (
    <>
      <PageHeader title="New deployment" subtitle="Preview where it would run and what it costs" />
      <div className="mt-6">
        <EmptyState title="The new deployment form is coming next" />
      </div>
    </>
  );
}
