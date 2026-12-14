import { describe, expect, it } from "vitest";
import type { Cluster, Workload } from "@/api/gen/types.gen";
import { describeTopology, layoutChips, layoutTopology } from "./topology-layout";

const NOW = Date.parse("2026-12-14T09:30:00Z");

const cluster = (over: Partial<Cluster> & Pick<Cluster, "name">): Cluster => ({
  cloud: "gcp",
  region: "us-central1",
  role: "spoke",
  gpus: { total: 8, busy: 2, type: "L4" },
  usdPerHour: 1,
  queue: { waiting: 0 },
  connected: true,
  lastSeen: "2026-12-14T09:30:00Z",
  ...over,
});

const workload = (name: string, over: Partial<Workload> = {}): Workload => ({
  kind: "TrainingRun",
  name,
  cluster: "s1",
  gpus: { count: 1, type: "L4", capacity: "spot" },
  status: { phase: "Running", message: "Running" },
  usdPerHour: 1,
  ...over,
});

describe("layoutChips", () => {
  it("fits short names in one row, most expensive first", () => {
    const chips = layoutChips([
      workload("cheap", { usdPerHour: 0.1 }),
      workload("dear", { usdPerHour: 2 }),
    ]);
    expect(chips.map((c) => c.label)).toEqual(["dear · 1 GPU", "cheap · 1 GPU"]);
  });

  it("collapses what does not fit into one '+N more' chip inside the row", () => {
    const many = ["alpha-training-run", "beta-training-run", "gamma-training-run", "delta-run"].map(
      (name, i) => workload(name, { usdPerHour: 10 - i }),
    );
    const chips = layoutChips(many);
    const last = chips.at(-1);
    expect(last?.label).toMatch(/^\+\d more$/);
    expect(chips.length).toBeLessThan(many.length);
    expect(last ? last.x + last.width : 0).toBeLessThanOrEqual(370);
  });

  it("says what an idle or failed workload is doing", () => {
    const chips = layoutChips([
      workload("nb", { status: { phase: "Idle", message: "" }, usdPerHour: 2 }),
      workload("bad", { status: { phase: "Failed", message: "" }, usdPerHour: 1 }),
    ]);
    expect(chips.map((c) => [c.label, c.tone])).toEqual([
      ["nb · idle", "warn"],
      ["bad · failed", "bad"],
    ]);
  });
});

describe("layoutTopology", () => {
  const hub = cluster({ name: "hub", role: "hub", gpus: { total: 0, busy: 0, type: "L4" } });

  it("stacks spokes on the right and centers the hub between them", () => {
    const t = layoutTopology(
      [hub, cluster({ name: "s1" }), cluster({ name: "s2", cloud: "aws" })],
      [],
      NOW,
    );
    expect(t.spokes.map((s) => s.cluster.name)).toEqual(["s1", "s2"]);
    expect(t.spokes[1]?.top).toBeGreaterThan((t.spokes[0]?.top ?? 0) + 128);
    expect(t.hub.top + t.hubGeometry.height / 2).toBe(t.height / 2);
  });

  it("marks a spoke that stopped pulling as disconnected, with its last-seen age", () => {
    const stale = cluster({ name: "s1", connected: false, lastSeen: "2026-12-14T09:15:00Z" });
    const [node] = layoutTopology([hub, stale], [], NOW).spokes;
    expect(node?.disconnected).toBe(true);
    expect(node?.stats).toBe("Disconnected, last seen 15 min ago");
    expect(node?.queue).toBe("Not pulling work from the hub");
  });

  it("words the queue from the contract's reason", () => {
    const waiting = cluster({ name: "s1", queue: { waiting: 2, reason: "waiting for a spot L4" } });
    expect(layoutTopology([hub, waiting], [], NOW).spokes[0]?.queue).toBe(
      "2 runs waiting for a spot L4",
    );
  });

  it("names the region only when two spokes share a cloud", () => {
    const two = layoutTopology(
      [
        hub,
        cluster({ name: "a", region: "us-east1" }),
        cluster({ name: "b", region: "europe-west4" }),
      ],
      [],
      NOW,
    );
    expect(two.spokes.map((s) => s.title)).toEqual([
      "GKE spoke us-east1",
      "GKE spoke europe-west4",
    ]);
  });

  it("leaves finished and scaled-to-zero workloads off the map", () => {
    const t = layoutTopology(
      [hub, cluster({ name: "s1" })],
      [
        workload("live"),
        workload("done", { status: { phase: "Succeeded", message: "" } }),
        workload("zero", { gpus: { count: 0, type: "L4", capacity: "spot" } }),
      ],
      NOW,
    );
    expect(t.spokes[0]?.workloadCount).toBe(1);
  });

  it("describes the map in words for screen readers", () => {
    const text = describeTopology(
      layoutTopology([hub, cluster({ name: "s1" })], [workload("live")], NOW),
    );
    expect(text).toContain("Hub hub, with 1 spoke");
    expect(text).toContain("s1: 2 of 8 GPUs busy");
    expect(text).toContain("1 workload");
  });
});
