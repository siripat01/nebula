import { createFileRoute, Link } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/deployments/")({ component: Deployments });

function Deployments() {
  return (
    <>
      <PageHeader
        title="Deployments"
        subtitle="Models served from your clusters"
        action={
          <Button asChild>
            <Link to="/deployments/new" search={(prev) => ({ project: prev.project })}>
              New deployment
            </Link>
          </Button>
        }
      />
      <div className="mt-6">
        <EmptyState title="The deployments list is coming next" />
      </div>
    </>
  );
}
