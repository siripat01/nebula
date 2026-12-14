import type {
  Cloud,
  Deployment,
  DeploymentPhase,
  Workload,
  WorkloadPhase,
} from "@/api/gen/types.gen";

export type Tone = "ok" | "warn" | "bad" | "neutral";

/** What a pill can show: a phase the contract sends, or "ScaledToZero", which only the UI derives. */
export type DisplayPhase = WorkloadPhase | DeploymentPhase | "ScaledToZero";

/** One row per phase the contract can send. A new phase in openapi.yaml fails typecheck here. */
export const phaseTone: Record<DisplayPhase, { tone: Tone; label: string }> = {
  Running: { tone: "ok", label: "Running" },
  Ready: { tone: "ok", label: "Ready" },
  Succeeded: { tone: "neutral", label: "Succeeded" },
  Pending: { tone: "warn", label: "Pending" },
  Idle: { tone: "warn", label: "Idle" },
  Scaling: { tone: "warn", label: "Scaling" },
  Failed: { tone: "bad", label: "Failed" },
  ScaledToZero: { tone: "neutral", label: "Scaled to zero" },
};

/** A Ready deployment with no replicas and a minimum of 0 is parked on purpose, not serving. */
export function deploymentPhase(d: Pick<Deployment, "status" | "replicas">): DisplayPhase {
  const { phase } = d.status;
  return phase === "Ready" && d.replicas.ready === 0 && d.replicas.min === 0
    ? "ScaledToZero"
    : phase;
}

export const clouds: Record<Cloud, { label: string; dotClass: string }> = {
  gcp: { label: "GKE", dotClass: "bg-gcp" },
  aws: { label: "EKS", dotClass: "bg-aws" },
};

/** Workloads that hold GPUs now: a scaled-to-zero deployment or a finished run is not live. */
export const isLive = (w: Workload) => w.gpus.count > 0 && w.status.phase !== "Succeeded";
