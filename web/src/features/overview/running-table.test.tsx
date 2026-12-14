import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Workload } from "@/api/gen/types.gen";
import { RunningTable } from "./running-table";

const workload = (name: string, usdPerHour: number): Workload => ({
  kind: "TrainingRun",
  name,
  cluster: "gke-spoke-us-central1",
  gpus: { count: 1, type: "L4", capacity: "spot" },
  status: { phase: "Running", message: "Running" },
  usdPerHour,
});

describe("RunningTable", () => {
  const clusters = [
    {
      name: "gke-spoke-us-central1",
      cloud: "gcp",
      region: "us-central1",
      role: "spoke",
      gpus: { total: 4, busy: 1, type: "L4" },
      usdPerHour: 1,
      queue: { waiting: 0 },
      connected: true,
      lastSeen: "2026-12-14T09:30:00Z",
    },
  ] as const;

  it("lists the most expensive workload first", () => {
    render(
      <>
        <h2 id="running-title">Running now</h2>
        <RunningTable
          workloads={[workload("cheap", 0.2), workload("dear", 1.5), workload("middle", 0.9)]}
          clusters={clusters}
        />
      </>,
    );
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "dear",
      "middle",
      "cheap",
    ]);
  });

  it("offers no sorting, since the order is by cost", () => {
    render(
      <>
        <h2 id="running-title">Running now</h2>
        <RunningTable workloads={[workload("a", 1)]} clusters={clusters} />
      </>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
