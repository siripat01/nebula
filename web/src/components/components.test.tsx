import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Rocket } from "lucide-react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { phaseDisplay } from "@/lib/registries";
import { Alert } from "./alert";
import { BurnRate, burnShare } from "./burn-rate";
import { CloudBadge } from "./cloud-badge";
import { CodeBlock } from "./code-block";
import { EmptyState } from "./empty-state";
import { NumberField } from "./number-field";
import { Panel } from "./panel";
import { ProblemState } from "./problem-state";
import { Segmented } from "./segmented";
import { Sparkline, sparklinePath } from "./sparkline";
import { StatTile } from "./stat-tile";
import { Status } from "./status";
import { Toaster, toast } from "./toast";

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

describe("Status", () => {
  const ring = (container: HTMLElement) => container.querySelector("[data-ring]");
  it("pulses a ring only for phases that are still changing", () => {
    for (const [phase, { changing }] of Object.entries(phaseDisplay)) {
      const { container, unmount } = render(<Status phase={phase as keyof typeof phaseDisplay} />);
      expect(ring(container) !== null, phase).toBe(changing);
      unmount();
    }
  });
  it("keeps the ring but stops its animation when the user prefers reduced motion", () => {
    const { container } = render(<Status phase="Scaling" />);
    expect(ring(container)).toHaveClass("motion-reduce:animate-none");
    expect(ring(container)).not.toHaveClass("motion-reduce:hidden");
  });
  it("shows the phase label by default", () => {
    render(<Status phase="Scaling" />);
    expect(screen.getByText("Scaling")).toBeInTheDocument();
  });
  it("shows the message in place of the label", () => {
    render(<Status phase="Running">Step 1,840 of 3,000</Status>);
    expect(screen.getByText("Step 1,840 of 3,000")).toBeInTheDocument();
    expect(screen.queryByText("Running")).not.toBeInTheDocument();
  });
  it("says every phase in words of its own, so color is never the only signal", () => {
    const labels = Object.values(phaseDisplay).map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const [phase, { label }] of Object.entries(phaseDisplay)) {
      const { unmount } = render(<Status phase={phase as keyof typeof phaseDisplay} />);
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    }
  });
});

describe("BurnRate", () => {
  it("formats the rate per hour", () => {
    render(<BurnRate usdPerHour={1.06} max={2} />);
    expect(screen.getByText("$1.06/h")).toBeInTheDocument();
  });
  it("fills the bar in proportion to max and clamps", () => {
    expect(burnShare(1, 4)).toBe(0.25);
    expect(burnShare(9, 4)).toBe(1);
    expect(burnShare(-1, 4)).toBe(0);
    expect(burnShare(1, 0)).toBe(0);
  });
});

describe("EmptyState", () => {
  it("draws an optional icon that screen readers skip", () => {
    const { container, rerender } = render(<EmptyState title="No deployments" />);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<EmptyState title="No deployments" icon={Rocket} />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { name: "No deployments" })).toBeInTheDocument();
  });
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

describe("Panel", () => {
  it("is a section named by its title, with meta and actions beside it", () => {
    render(
      <Panel title="Scaling" meta="2 of 4" actions={<button type="button">Edit</button>}>
        body
      </Panel>,
    );
    const region = screen.getByRole("region", { name: "Scaling" });
    expect(region).toHaveTextContent("2 of 4");
    expect(region).toHaveTextContent("body");
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });
  it("has no region without a title, unless given an aria-label", () => {
    const { rerender } = render(<Panel>body</Panel>);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    rerender(<Panel aria-label="Spend">body</Panel>);
    expect(screen.getByRole("region", { name: "Spend" })).toBeInTheDocument();
  });
  it("titles at h2 unless told to sit one level lower", () => {
    const { rerender } = render(<Panel title="Reply">body</Panel>);
    expect(screen.getByRole("heading", { level: 2, name: "Reply" })).toBeInTheDocument();
    rerender(
      <Panel title="Reply" headingLevel={3}>
        body
      </Panel>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Reply" })).toBeInTheDocument();
  });
  it("shows the footer", () => {
    render(<Panel footer="Updated now">body</Panel>);
    expect(screen.getByText("Updated now")).toBeInTheDocument();
  });
});

describe("Alert", () => {
  it("announces bad at once and the other tones politely", () => {
    const { rerender } = render(<Alert tone="bad" title="Not connected" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Not connected");
    for (const tone of ["warn", "info"] as const) {
      rerender(<Alert tone={tone} title="Heads up" />);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Heads up");
    }
  });
  it("titles at h2 unless told to sit one level lower", () => {
    const { rerender } = render(<Alert tone="info" title="Heads up" />);
    expect(screen.getByRole("heading", { level: 2, name: "Heads up" })).toBeInTheDocument();
    rerender(<Alert tone="info" title="Heads up" headingLevel={3} />);
    expect(screen.getByRole("heading", { level: 3, name: "Heads up" })).toBeInTheDocument();
  });
  it("shows the detail and the action under a heading", () => {
    render(
      <Alert tone="warn" title="Budget used" action={<button type="button">Set a cap</button>}>
        86% with 16 days left.
      </Alert>,
    );
    expect(screen.getByRole("heading", { name: "Budget used" })).toBeInTheDocument();
    expect(screen.getByText("86% with 16 days left.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set a cap" })).toBeInTheDocument();
  });
});

describe("Segmented", () => {
  const options = [
    { value: undefined, label: "All", count: 3 },
    { value: "aws", label: "EKS", count: 1 },
    { value: "gcp", label: "GKE", count: 2 },
  ] as const;
  it("is a radio group named by its label, with counts in each name", () => {
    render(<Segmented label="Cloud" value="aws" options={options} onValueChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Cloud" });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((r) => r.getAttribute("aria-label")),
    ).toEqual(["All, 3", "EKS, 1", "GKE, 2"]);
    expect(screen.getByRole("radio", { name: "EKS, 1" })).toBeChecked();
  });
  it("reports the chosen value, and undefined for All, by click and by arrow key", async () => {
    const onValueChange = vi.fn();
    render(<Segmented label="Cloud" value="aws" options={options} onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "GKE, 2" }));
    expect(onValueChange).toHaveBeenLastCalledWith("gcp");
    await userEvent.click(screen.getByRole("radio", { name: "All, 3" }));
    expect(onValueChange).toHaveBeenLastCalledWith(undefined);
  });
  it("enters the group on the checked choice and moves with the arrow keys", async () => {
    const onValueChange = vi.fn();
    render(<Segmented label="Cloud" value="aws" options={options} onValueChange={onValueChange} />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "EKS, 1" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight>}");
    await waitFor(() => expect(onValueChange).toHaveBeenLastCalledWith("gcp"));
    await userEvent.keyboard("{/ArrowRight}");
  });
});

describe("StatTile", () => {
  it("shows the value and target before any series", () => {
    const { container } = render(
      <StatTile
        label="Time to first token, p95"
        value="312"
        unit="ms"
        target={{ value: 800, current: 312, label: "Target 800 ms" }}
      />,
    );
    expect(screen.getByText("Time to first token, p95")).toBeInTheDocument();
    expect(screen.getByText("312")).toHaveTextContent("312 ms");
    expect(screen.getByText("Target 800 ms")).toBeInTheDocument();
    expect(screen.queryByText(/Over target/)).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });
  it("adds a sparkline, hidden from assistive tech, when the series arrives", () => {
    const { container } = render(<StatTile label="Requests" value="14" series={[1, 3, 2]} />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
  it("says Over target in words, and tints the value, when current passes the target", () => {
    render(
      <StatTile
        label="TTFT"
        value="1200"
        unit="ms"
        target={{ value: 800, current: 1200, label: "Target 800 ms" }}
      />,
    );
    expect(screen.getByText(/Over target/)).toBeInTheDocument();
    expect(screen.getByText("1200")).toHaveClass("text-warn");
  });
  it("is not over target at the target", () => {
    render(
      <StatTile
        label="TTFT"
        value="800"
        target={{ value: 800, current: 800, label: "Target 800 ms" }}
      />,
    );
    expect(screen.queryByText(/Over target/)).not.toBeInTheDocument();
  });
});

describe("Sparkline", () => {
  it("draws nothing for fewer than two points", () => {
    const { container } = render(<Sparkline values={[4]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("runs left to right and puts higher values higher up", () => {
    expect(sparklinePath([0, 10])).toBe("M0.0,32.0 L120.0,2.0");
  });
  it("draws a flat series as a straight line through the middle", () => {
    expect(sparklinePath([5, 5, 5])).toBe("M0.0,17.0 L60.0,17.0 L120.0,17.0");
  });
});

describe("CodeBlock", () => {
  const tabs = [
    { id: "curl", label: "curl", code: "curl https://x/v1" },
    { id: "python", label: "Python", code: 'OpenAI(base_url="https://x/v1")' },
  ] as const;
  it("shows one example at a time and switches with the arrow keys", async () => {
    render(<CodeBlock label="Examples" tabs={tabs} />);
    expect(screen.getByRole("tablist", { name: "Examples" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("curl https://x/v1");
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "curl" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Python" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("OpenAI(base_url");
  });
  it("copies the shown example and announces it", async () => {
    const user = userEvent.setup();
    render(<CodeBlock label="Examples" tabs={tabs} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe("curl https://x/v1");
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
  });
  it("announces a failed copy instead of rejecting", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(<CodeBlock label="Examples" tabs={tabs} />);
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(screen.getByRole("status")).toHaveTextContent("Copy failed");
    expect(screen.getByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });
});

function Harness({ initial, min, max }: { initial: number; min?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return (
    <NumberField
      aria-label="Minimum replicas"
      value={value}
      onValueChange={setValue}
      min={min}
      max={max}
      decrementLabel="Fewer minimum replicas"
      incrementLabel="More minimum replicas"
    />
  );
}

describe("NumberField", () => {
  const input = () => screen.getByRole("spinbutton", { name: "Minimum replicas" });

  it("steps with the buttons", async () => {
    render(<Harness initial={1} />);
    await userEvent.click(screen.getByRole("button", { name: "More minimum replicas" }));
    expect(input()).toHaveValue(2);
    await userEvent.click(screen.getByRole("button", { name: "Fewer minimum replicas" }));
    expect(input()).toHaveValue(1);
  });
  it("steps with the arrow keys", async () => {
    render(<Harness initial={1} />);
    input().focus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowDown}");
    expect(input()).toHaveValue(2);
  });
  it("disables a button at its bound and holds the value there", async () => {
    render(<Harness initial={0} min={0} max={1} />);
    expect(screen.getByRole("button", { name: "Fewer minimum replicas" })).toBeDisabled();
    input().focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(input()).toHaveValue(0);
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(input()).toHaveValue(1);
    expect(screen.getByRole("button", { name: "More minimum replicas" })).toBeDisabled();
  });
  it("keeps the buttons out of the tab order, since the arrow keys do the same", async () => {
    render(<Harness initial={1} />);
    await userEvent.tab();
    expect(input()).toHaveFocus();
    await userEvent.tab();
    expect(input()).not.toHaveFocus();
    expect(screen.getByRole("button", { name: "More minimum replicas" })).not.toHaveFocus();
  });
});

describe("Toast", () => {
  it("shows a toast called from outside React, politely announced, and Escape closes it", async () => {
    render(<Toaster />);
    act(() => toast({ title: "Deployment faq-bot created", description: "Placed on gke" }));
    expect((await screen.findAllByText("Deployment faq-bot created")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Placed on gke").length).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Deployment faq-bot created")).toBeNull());
  });
  it("closes with its Dismiss button", async () => {
    render(<Toaster />);
    act(() => toast({ title: "Saved" }));
    // jsdom has no pointer capture, which a Radix toast needs for a click, so use the keyboard.
    (await screen.findByRole("button", { name: "Dismiss" })).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByText("Saved")).toBeNull());
  });
});
