import { describe, expect, it } from "vitest";
import type { Workload } from "@/api/gen/types.gen";
import { deploymentPhase, isLive, phaseTone } from "./registries";

const replicas = (min: number, ready: number) => ({ min, max: 2, ready });

describe("deploymentPhase", () => {
  it("shows a Ready deployment with no replicas and a minimum of 0 as scaled to zero", () => {
    const phase = deploymentPhase({
      status: { phase: "Ready", message: "" },
      replicas: replicas(0, 0),
    });
    expect(phase).toBe("ScaledToZero");
    expect(phaseTone[phase]).toEqual({ tone: "neutral", label: "Scaled to zero" });
  });
  it("keeps Ready when a replica serves", () => {
    expect(
      deploymentPhase({ status: { phase: "Ready", message: "" }, replicas: replicas(0, 1) }),
    ).toBe("Ready");
  });
  it("keeps Ready when the minimum is above 0, since zero ready replicas is then not by design", () => {
    expect(
      deploymentPhase({ status: { phase: "Ready", message: "" }, replicas: replicas(1, 0) }),
    ).toBe("Ready");
  });
  it("leaves other phases alone", () => {
    expect(
      deploymentPhase({ status: { phase: "Failed", message: "" }, replicas: replicas(0, 0) }),
    ).toBe("Failed");
  });
});

describe("isLive", () => {
  const workload = (count: number, phase: Workload["status"]["phase"]): Workload => ({
    kind: "TrainingRun",
    name: "run",
    cluster: "gke-spoke-us-central1",
    gpus: { count, type: "L4", capacity: "spot" },
    status: { phase, message: "" },
    usdPerHour: 0,
  });

  it("is true for a workload that holds GPUs, whatever it is doing", () => {
    for (const phase of ["Running", "Idle", "Pending", "Failed"] as const) {
      expect(isLive(workload(2, phase))).toBe(true);
    }
  });
  it("is false for a finished run and for one that holds no GPU", () => {
    expect(isLive(workload(2, "Succeeded"))).toBe(false);
    expect(isLive(workload(0, "Idle"))).toBe(false);
  });
});
