import type { Cloud, DeploymentPhase, WorkloadPhase } from "@/api/gen/types.gen";

export type Tone = "ok" | "warn" | "bad" | "neutral";

/** One row per phase the contract can send. A new phase in openapi.yaml fails typecheck here. */
export const phaseTone: Record<WorkloadPhase | DeploymentPhase, { tone: Tone; label: string }> = {
  Running: { tone: "ok", label: "Running" },
  Ready: { tone: "ok", label: "Ready" },
  Succeeded: { tone: "neutral", label: "Succeeded" },
  Pending: { tone: "warn", label: "Pending" },
  Idle: { tone: "warn", label: "Idle" },
  Scaling: { tone: "warn", label: "Scaling" },
  Failed: { tone: "bad", label: "Failed" },
};

export const clouds: Record<Cloud, { label: string; dotClass: string }> = {
  gcp: { label: "GKE", dotClass: "bg-gcp" },
  aws: { label: "EKS", dotClass: "bg-aws" },
};
