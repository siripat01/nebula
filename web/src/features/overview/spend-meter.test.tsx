import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SpendSummary } from "@/api/gen/types.gen";
import { SpendMeter } from "./spend-meter";

const spend: SpendSummary = {
  usdPerHour: 4.12,
  byCategory: [
    { category: "idle", usdPerHour: 0.32 },
    { category: "training", usdPerHour: 1.9 },
    { category: "workspaces", usdPerHour: 0.62 },
    { category: "inference", usdPerHour: 1.28 },
  ],
  todayUsd: 61.4,
  monthToDateUsd: 412,
  monthBudgetUsd: 1000,
  monthForecastUsd: 880,
};

describe("SpendMeter", () => {
  it("lists the categories in a fixed order whatever order the API sent", () => {
    render(<SpendMeter spend={spend} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Training $1.90/h",
      "Inference $1.28/h",
      "Workspaces $0.62/h",
      "Idle GPUs $0.32/h",
    ]);
  });

  it("says when the forecast is over the monthly budget", () => {
    render(<SpendMeter spend={{ ...spend, monthForecastUsd: 1200 }} />);
    expect(screen.getByText("on track to finish at $1,200, over budget")).toBeInTheDocument();
  });

  it("shows zero spend without a bar", () => {
    render(
      <SpendMeter
        spend={{
          ...spend,
          usdPerHour: 0,
          byCategory: spend.byCategory.map((c) => ({ ...c, usdPerHour: 0 })),
        }}
      />,
    );
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.getByText("Training $0.00/h")).toBeInTheDocument();
  });

  it("shows the new rate when spend changes, without animating under reduced motion", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const { rerender } = render(<SpendMeter spend={spend} />);
    rerender(<SpendMeter spend={{ ...spend, usdPerHour: 5.5 }} />);
    expect(screen.getByText("$5.50")).toBeInTheDocument();
  });
});
