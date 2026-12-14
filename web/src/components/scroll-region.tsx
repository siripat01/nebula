import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

interface ScrollRegionProps {
  label: string;
  children: ReactNode;
  /** Replaces the default horizontal scroll, for a region that also scrolls vertically. */
  className?: string;
  ref?: Ref<HTMLElement>;
}

/** A wide table scrolls inside this box, not the page, and the keyboard can reach it to scroll. */
export function ScrollRegion({ label, children, className, ref }: ScrollRegionProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be reachable by keyboard
    <section ref={ref} aria-label={label} tabIndex={0} className={cn("overflow-x-auto", className)}>
      {children}
    </section>
  );
}
