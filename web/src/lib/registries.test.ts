import { describe, expect, it } from "vitest";
import type { Workload } from "@/api/gen/types.gen";
import { canChat, deploymentPhase, isLive, phaseDisplay, ttftStatus } from "./registries";

const replicas = (min: number, ready: number) => ({ min, max: 2, ready });

describe("deploymentPhase", () => {
  it("shows a Ready deployment with no replicas and a minimum of 0 as scaled to zero", () => {
    const phase = deploymentPhase({
      status: { phase: "Ready", message: "" },
      replicas: replicas(0, 0),
    });
    expect(phase).toBe("ScaledToZero");
    expect(phaseDisplay[phase]).toEqual({
      tone: "neutral",
      label: "Scaled to zero",
      changing: false,
    });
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

describe("canChat", () => {
  it("refuses a Pending or Failed deployment, as the API does", () => {
    expect(canChat({ status: { phase: "Pending", message: "" } })).toBe(false);
    expect(canChat({ status: { phase: "Failed", message: "" } })).toBe(false);
  });
  it("allows one that is Ready or Scaling", () => {
    expect(canChat({ status: { phase: "Ready", message: "" } })).toBe(true);
    expect(canChat({ status: { phase: "Scaling", message: "" } })).toBe(true);
  });
});

describe("ttftStatus", () => {
  const deployment = (ttftP95Ms: number) => ({
    metrics: { requestsPerSecond: 1, ttftP95Ms, tokensPerSecond: 1 },
    slo: { ttftP95Ms: 800 },
  });

  it("has no reading without traffic", () => {
    expect(ttftStatus(deployment(0))).toEqual({ state: "idle" });
  });
  it("is ok at or under the target and over above it", () => {
    expect(ttftStatus(deployment(800))).toEqual({ state: "ok", ms: 800, target: 800 });
    expect(ttftStatus(deployment(801))).toEqual({ state: "over", ms: 801, target: 800 });
  });
});

describe("phaseDisplay", () => {
  it("marks only Pending and Scaling as still changing", () => {
    const changing = Object.entries(phaseDisplay)
      .filter(([, info]) => info.changing)
      .map(([phase]) => phase);
    expect(changing.sort()).toEqual(["Pending", "Scaling"]);
  });
});
