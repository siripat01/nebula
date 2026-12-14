import { Skeleton } from "@/components/ui/skeleton";

export function ListSkeleton() {
  return (
    <div role="status" aria-label="Loading deployments" className="mt-6">
      <Skeleton className="h-[260px] rounded-lg" />
    </div>
  );
}
