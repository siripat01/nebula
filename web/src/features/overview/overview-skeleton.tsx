import { Skeleton } from "@/components/ui/skeleton";

/** Same three panels as the loaded page, so nothing jumps when data arrives. */
export function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Loading overview" className="mt-5 space-y-4">
      <Skeleton className="h-[104px] rounded-lg" />
      <Skeleton className="h-[330px] rounded-lg" />
      <Skeleton className="h-[260px] rounded-lg" />
    </div>
  );
}
