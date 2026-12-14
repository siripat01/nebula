import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/")({ component: Overview });

function Overview() {
  return (
    <>
      <PageHeader title="Overview" subtitle="Spend, clusters and what is running now" />
      <div className="mt-6">
        <EmptyState
          title="Overview is coming next"
          description="Spend, the cluster map and running workloads land here."
        />
      </div>
    </>
  );
}
