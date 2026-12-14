import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BurnRate } from "./burn-rate";
import { CloudBadge } from "./cloud-badge";
import { EmptyState } from "./empty-state";
import { ProblemState } from "./problem-state";
import { StatusPill } from "./status-pill";

describe("CloudBadge", () => {
  it("names the cloud and region in text", () => {
    render(<CloudBadge cloud="gcp" region="us-central1" />);
    expect(screen.getByText("GKE us-central1")).toBeInTheDocument();
  });
  it("shows only the cloud without a region", () => {
    render(<CloudBadge cloud="aws" />);
    expect(screen.getByText("EKS")).toBeInTheDocument();
  });
});

describe("StatusPill", () => {
  it("shows the phase label by default", () => {
    render(<StatusPill phase="Scaling" />);
    expect(screen.getByText("Scaling")).toBeInTheDocument();
  });
  it("shows the message in place of the label", () => {
    render(<StatusPill phase="Running">Step 1,840 of 3,000</StatusPill>);
    expect(screen.getByText("Step 1,840 of 3,000")).toBeInTheDocument();
    expect(screen.queryByText("Running")).not.toBeInTheDocument();
  });
  it("colors by tone: failed is not styled like running", () => {
    render(
      <>
        <StatusPill phase="Running" />
        <StatusPill phase="Failed" />
      </>,
    );
    expect(screen.getByText("Running").className).toContain("text-ok-text");
    expect(screen.getByText("Failed").className).toContain("text-bad");
  });
});

describe("BurnRate", () => {
  it("formats the rate per hour", () => {
    render(<BurnRate usdPerHour={1.06} max={2} />);
    expect(screen.getByText("$1.06/h")).toBeInTheDocument();
  });
  it("fills the bar in proportion to max and clamps", () => {
    const { container, rerender } = render(<BurnRate usdPerHour={1} max={4} />);
    expect(container.querySelector("i")).toHaveStyle({ width: "25%" });
    rerender(<BurnRate usdPerHour={9} max={4} />);
    expect(container.querySelector("i")).toHaveStyle({ width: "100%" });
    rerender(<BurnRate usdPerHour={1} max={0} />);
    expect(container.querySelector("i")).toHaveStyle({ width: "0%" });
  });
});

describe("EmptyState", () => {
  it("shows the title, description and action", () => {
    render(
      <EmptyState
        title="No deployments"
        description="Create one."
        action={<button type="button">New</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "No deployments" })).toBeInTheDocument();
    expect(screen.getByText("Create one.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
  });
});

describe("ProblemState", () => {
  const problem = { title: "Service unavailable", detail: "The scheduler is restarting." };
  it("is an alert with the problem title and detail", () => {
    render(<ProblemState problem={problem} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable");
    expect(screen.getByRole("alert")).toHaveTextContent("The scheduler is restarting.");
  });
  it("offers retry only when given a handler, and calls it", async () => {
    const { rerender } = render(<ProblemState problem={problem} />);
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    const onRetry = vi.fn();
    rerender(<ProblemState problem={problem} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
