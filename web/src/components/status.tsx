import type { ReactNode } from "react";
import { type DisplayPhase, phaseDisplay, type Tone } from "@/lib/registries";
import { cn } from "@/lib/utils";

const dotClass: Record<Tone, string> = {
  ok: "bg-ok text-ok",
  warn: "bg-warn text-warn",
  bad: "bg-bad text-bad",
  neutral: "text-s3 shadow-[inset_0_0_0_1.5px_currentColor]",
};

interface StatusProps {
  phase: DisplayPhase;
  children?: ReactNode;
}

export function Status({ phase, children }: StatusProps) {
  const { tone, label, changing } = phaseDisplay[phase];
  return (
    <span className="inline-flex items-center gap-[7px] text-[13px] font-medium whitespace-nowrap">
      <i aria-hidden className={cn("relative size-2 shrink-0 rounded-full", dotClass[tone])}>
        {changing && (
          <span
            data-ring
            className="absolute inset-0 animate-ping rounded-full border-[1.5px] border-current [animation-duration:1.8s] motion-reduce:-inset-[3px] motion-reduce:animate-none"
          />
        )}
      </i>
      <span className={tone === "neutral" ? "text-muted" : "text-ink"}>{children ?? label}</span>
    </span>
  );
}
