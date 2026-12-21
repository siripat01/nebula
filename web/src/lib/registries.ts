import type {
  Cloud,
  Deployment,
  DeploymentPhase,
  Workload,
  WorkloadPhase,
} from "@/api/gen/types.gen";

export type Tone = "ok" | "warn" | "bad" | "neutral";

export type DisplayPhase = WorkloadPhase | DeploymentPhase | "ScaledToZero";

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

export function deploymentPhase(d: Pick<Deployment, "status" | "replicas">): DisplayPhase {
  const { phase } = d.status;
  return phase === "Ready" && d.replicas.ready === 0 && d.replicas.min === 0
    ? "ScaledToZero"
    : phase;
}

export const clouds: Record<Cloud, { label: string; colorVar: string }> = {
  gcp: { label: "GKE", colorVar: "var(--gcp)" },
  aws: { label: "EKS", colorVar: "var(--aws)" },
  local: { label: "kind", colorVar: "var(--local)" },
};

export type TtftStatus = { state: "idle" } | { state: "ok" | "over"; ms: number; target: number };

export function ttftStatus({ metrics, slo }: Pick<Deployment, "metrics" | "slo">): TtftStatus {
  const ms = metrics.ttftP95Ms;
  if (ms === 0) return { state: "idle" };
  return { state: ms > slo.ttftP95Ms ? "over" : "ok", ms, target: slo.ttftP95Ms };
}

export const isLive = (w: Workload) => w.gpus.count > 0 && w.status.phase !== "Succeeded";

export const canChat = (d: Pick<Deployment, "status">) =>
  d.status.phase !== "Pending" && d.status.phase !== "Failed";
