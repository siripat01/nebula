import { TriangleAlert } from "lucide-react";
import type { Problem } from "@/api/gen/types.gen";
import { Button } from "@/components/ui/button";

interface ProblemStateProps {
  problem: Pick<Problem, "title" | "detail">;
  onRetry?: () => void;
}

/** What a failed request looks like on any page: the problem's own words and a way to retry. */
export function ProblemState({ problem, onRetry }: ProblemStateProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-4 rounded-lg border border-rule bg-surface p-5"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bad-bg text-bad">
        <TriangleAlert className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-base font-semibold">{problem.title}</h2>
        <p className="mt-1 text-sm text-muted">{problem.detail}</p>
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
