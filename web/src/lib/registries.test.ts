import { describe, expect, it } from "vitest";
import { deploymentPhase, phaseTone } from "./registries";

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
