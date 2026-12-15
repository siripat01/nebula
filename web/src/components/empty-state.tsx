import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}

export function EmptyState({ title, description, action, icon: Icon }: EmptyStateProps) {
  return (
    <div className="rounded-lg border border-dashed border-rule bg-surface px-6 py-12 text-center">
      {Icon && (
        <div className="mx-auto mb-3 grid size-11 place-items-center rounded-[11px] bg-canvas text-muted shadow-[inset_0_0_0_1px_var(--rule),0_1px_2px_rgb(15_23_42/0.06)]">
          <Icon className="size-5" aria-hidden />
        </div>
      )}
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {description && <p className="mx-auto mt-1 max-w-prose text-sm text-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
