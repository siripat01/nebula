import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

interface TitledPanel {
  title: string;
  headingLevel?: 2 | 3;
  meta?: ReactNode;
  actions?: ReactNode;
  "aria-label"?: never;
}

interface UntitledPanel {
  title?: undefined;
  headingLevel?: never;
  meta?: never;
  actions?: never;
}

type PanelProps = Omit<ComponentProps<"div">, "title"> &
  (TitledPanel | UntitledPanel) & { footer?: ReactNode };

export function Panel({
  title,
  headingLevel = 2,
  meta,
  actions,
  footer,
  className,
  children,
  ...rest
}: PanelProps) {
  const titleId = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const frame = cn("min-w-0 rounded-xl border border-rule bg-surface", className);
  const body = (
    <>
      {title && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule px-5 py-3">
          <Heading id={titleId} className="font-display text-[15px] font-semibold">
            {title}
          </Heading>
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
  return title || rest["aria-label"] ? (
    <section {...rest} aria-labelledby={title ? titleId : undefined} className={frame}>
      {body}
    </section>
  ) : (
    <div {...rest} className={frame}>
      {body}
    </div>
  );
}
