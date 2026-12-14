import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { NewDeploymentForm } from "@/features/deployments/new/new-deployment-form";
import { useProject } from "@/lib/project";

export const Route = createFileRoute("/_project/deployments/new")({ component: NewDeployment });

function NewDeployment() {
  const project = useProject();
  return (
    <>
      <PageHeader title="New deployment" subtitle="Preview where it would run and what it costs" />
      <NewDeploymentForm key={project} project={project} />
    </>
  );
}
