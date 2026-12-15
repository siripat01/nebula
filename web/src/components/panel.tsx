import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

interface PanelProps extends Omit<ComponentProps<"div">, "title"> {
  title?: string;
  /** Accessible name for a panel without a visible title. */
  label?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
}

export function Panel({
  title,
  label,
  meta,
  actions,
  footer,
  className,
  children,
  ...rest
}: PanelProps) {
  const titleId = useId();
  const frame = cn("min-w-0 rounded-xl border border-rule bg-surface", className);
  const body = (
    <>
      {title && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule px-5 py-3">
          <h2 id={titleId} className="font-display text-[15px] font-semibold">
            {title}
          </h2>
          {meta && <div className="text-[13px] text-muted">{meta}</div>}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="px-5 py-4">{children}</div>
      {footer && (
        <div className="rounded-b-xl border-t border-rule px-5 py-2.5 text-[13px] text-muted">
          {footer}
        </div>
      )}
    </>
  );
  return title || label ? (
    <section
      {...rest}
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : label}
      className={frame}
    >
      {body}
    </section>
  ) : (
    <div {...rest} className={frame}>
      {body}
    </div>
  );
}
