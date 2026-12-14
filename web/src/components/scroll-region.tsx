import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

interface ScrollRegionProps {
  label: string;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
}

export function ScrollRegion({ label, children, className, ref }: ScrollRegionProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard
    <section ref={ref} aria-label={label} tabIndex={0} className={cn("overflow-x-auto", className)}>
      {children}
    </section>
  );
}
