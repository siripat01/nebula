import type { ReactNode } from "react";
import { type DisplayPhase, phaseTone, type Tone } from "@/lib/registries";
import { cn } from "@/lib/utils";

const toneClass: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok-text",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  neutral: "bg-canvas text-muted ring-1 ring-inset ring-rule",
};

interface StatusPillProps {
  phase: DisplayPhase;
  /** Replaces the phase label, for example the status message "Step 1,840 of 3,000". */
  children?: ReactNode;
}

export function StatusPill({ phase, children }: StatusPillProps) {
  const { tone, label } = phaseTone[phase];
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2 py-0.5 text-[13px] font-medium",
        toneClass[tone],
      )}
    >
      {children ?? label}
    </span>
  );
}
