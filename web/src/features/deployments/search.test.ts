import { describe, expect, it } from "vitest";
import type { Cloud, DeploymentPhase } from "@/api/gen/types.gen";
import { facet } from "./search";

function row(name: string, cloud: Cloud, phase: DeploymentPhase, ready = 1) {
  return { name, cloud, status: { phase, message: "" }, replicas: { ready, min: 1, max: 2 } };
}

const all = [
  row("a", "gcp", "Ready"),
  row("b", "gcp", "Failed"),
  row("c", "aws", "Ready"),
  row("d", "aws", "Scaling"),
  row("e", "aws", "Ready", 0),
];

const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("facet", () => {
  it("counts everything and shows everything with no filter", () => {
    const { shown, statusCounts, cloudCounts } = facet(all, {});
    expect(names(shown)).toEqual(["a", "b", "c", "d", "e"]);
    expect(statusCounts).toMatchObject({ all: 5, Ready: 3, Failed: 1, Scaling: 1, Pending: 0 });
    expect(cloudCounts).toEqual({ all: 5, gcp: 2, aws: 3, local: 0 });
  });

  it("counts statuses within the chosen cloud, and clouds within the chosen status", () => {
    const { shown, statusCounts, cloudCounts } = facet(all, { status: "Ready", cloud: "aws" });
    expect(names(shown)).toEqual(["c", "e"]);
    expect(statusCounts).toMatchObject({ all: 3, Ready: 2, Failed: 0, Scaling: 1 });
    expect(cloudCounts).toEqual({ all: 3, gcp: 1, aws: 2, local: 0 });
  });

  it("keeps a filter's own counts out of its own faceting", () => {
    const { statusCounts, cloudCounts } = facet(all, { status: "Failed" });
    expect(statusCounts.all).toBe(5);
    expect(cloudCounts).toEqual({ all: 1, gcp: 1, aws: 0, local: 0 });
  });

  it("tells a scaled-to-zero Ready deployment from a ready one", () => {
    const scaledToZero = { ...row("z", "gcp", "Ready", 0), replicas: { ready: 0, min: 0, max: 1 } };
    const { statusCounts } = facet([scaledToZero], {});
    expect(statusCounts).toMatchObject({ Ready: 0, ScaledToZero: 1 });
  });
});
