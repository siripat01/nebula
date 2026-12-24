import type { Problem } from "@/api/gen/types.gen";
import { Alert } from "@/components/alert";
import { Button } from "@/components/ui/button";

interface ProblemStateProps {
  problem: Pick<Problem, "title" | "detail">;
  onRetry?: () => void;
  headingLevel?: 2 | 3;
}

export function ProblemState({ problem, onRetry, headingLevel }: ProblemStateProps) {
  return (
    <Alert
      tone="bad"
      title={problem.title}
      headingLevel={headingLevel}
      action={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {problem.detail}
    </Alert>
  );
}
