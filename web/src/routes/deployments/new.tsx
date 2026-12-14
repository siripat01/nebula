import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { NewDeploymentForm } from "@/features/deployments/new/new-deployment-form";
import { useProject } from "@/lib/project";

export const Route = createFileRoute("/deployments/new")({ component: NewDeployment });

function NewDeployment() {
  const project = useProject();
  return (
    <>
      <PageHeader title="New deployment" subtitle="Preview where it would run and what it costs" />
      {project ? (
        <NewDeploymentForm key={project} project={project} />
      ) : (
        <div className="mt-6">
          <EmptyState
            title="Choose a project first"
            description="Deployments belong to a project."
          />
        </div>
      )}
    </>
  );
}
