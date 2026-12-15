import type {
  Cloud,
  Deployment,
  DeploymentPhase,
  Workload,
  WorkloadPhase,
} from "@/api/gen/types.gen";

export type Tone = "ok" | "warn" | "bad" | "neutral";

export type DisplayPhase = WorkloadPhase | DeploymentPhase | "ScaledToZero";

interface PhaseInfo {
  tone: Tone;
  label: string;
  /** The phase has not settled yet, so the UI marks it as in motion. */
  changing: boolean;
}

export const phaseTone: Record<DisplayPhase, PhaseInfo> = {
  Running: { tone: "ok", label: "Running", changing: false },
  Ready: { tone: "ok", label: "Ready", changing: false },
  Succeeded: { tone: "neutral", label: "Succeeded", changing: false },
  Pending: { tone: "warn", label: "Pending", changing: true },
  Idle: { tone: "warn", label: "Idle", changing: false },
  Scaling: { tone: "warn", label: "Scaling", changing: true },
  Failed: { tone: "bad", label: "Failed", changing: false },
  ScaledToZero: { tone: "neutral", label: "Scaled to zero", changing: false },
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
