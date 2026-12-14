import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

/** An empty view says what is missing and offers the next step. */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-lg border border-dashed border-rule bg-surface px-6 py-12 text-center">
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {description && <p className="mx-auto mt-1 max-w-prose text-sm text-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
