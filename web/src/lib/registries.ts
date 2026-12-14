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

/** `colorVar` is the cloud's identity color, for marks drawn in CSS, SVG or a chart. */
export const clouds: Record<Cloud, { label: string; colorVar: string }> = {
  gcp: { label: "GKE", colorVar: "var(--gcp)" },
  aws: { label: "EKS", colorVar: "var(--aws)" },
};

export type TtftStatus = { state: "idle" } | { state: "ok" | "over"; ms: number; target: number };

/** How a deployment's p95 time to first token compares with its target; no traffic means no reading. */
export function ttftStatus({ metrics, slo }: Pick<Deployment, "metrics" | "slo">): TtftStatus {
  const ms = metrics.ttftP95Ms;
  if (ms === 0) return { state: "idle" };
  return { state: ms > slo.ttftP95Ms ? "over" : "ok", ms, target: slo.ttftP95Ms };
}

/** Workloads that hold GPUs now: a scaled-to-zero deployment or a finished run is not live. */
export const isLive = (w: Workload) => w.gpus.count > 0 && w.status.phase !== "Succeeded";

/** The API refuses a chat while a deployment has no replicas to answer (Pending) or has failed. */
export const canChat = (d: Pick<Deployment, "status">) =>
  d.status.phase !== "Pending" && d.status.phase !== "Failed";
