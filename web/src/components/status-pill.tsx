import type { ReactNode } from "react";
import type { DeploymentPhase, WorkloadPhase } from "@/api/gen/types.gen";
import { phaseTone, type Tone } from "@/lib/registries";
import { cn } from "@/lib/utils";

const toneClass: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok-text",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  neutral: "bg-rule text-muted",
};

interface StatusPillProps {
  phase: WorkloadPhase | DeploymentPhase;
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
