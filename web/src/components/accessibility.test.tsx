import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import axe from "axe-core";
import { Rocket } from "lucide-react";
import { describe, expect, it } from "vitest";
import { Alert } from "./alert";
import { BurnRate } from "./burn-rate";
import { CloudBadge } from "./cloud-badge";
import { EmptyState } from "./empty-state";
import { PageHeader } from "./page-header";
import { ProblemState } from "./problem-state";
import { Status } from "./status";
import { Skeleton } from "./ui/skeleton";

function Everything() {
  return (
    <main>
      <PageHeader title="Showcase" subtitle="Every shared component" />
      <table>
        <caption>Workloads</caption>
        <thead>
          <tr>
            <th>Cloud</th>
            <th>Status</th>
            <th>Burn rate</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <CloudBadge cloud="gcp" region="us-central1" />
            </td>
            <td>
              <Status phase="Running">Step 1,840 of 3,000</Status>
            </td>
            <td>
              <BurnRate usdPerHour={1.06} max={2} />
            </td>
          </tr>
          <tr>
            <td>
              <CloudBadge cloud="aws" region="us-east-1" />
            </td>
            <td>
              <Status phase="Failed" />
            </td>
            <td>
              <BurnRate usdPerHour={0.84} max={2} />
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        icon={Rocket}
        title="No deployments"
        description="Create one."
        action={<button type="button">New</button>}
      />
      <ProblemState
        problem={{ title: "Service unavailable", detail: "Try again." }}
        onRetry={() => {}}
      />
      <Alert tone="warn" title="Budget used" action={<button type="button">Set a cap</button>}>
        86% with 16 days left.
      </Alert>
      <Alert tone="info" title="Dry run" />
      <Skeleton className="h-4 w-40" aria-hidden />
    </main>
  );
}

describe("shared components", () => {
  it("have no axe violations on one page", async () => {
    const { container } = render(<Everything />);
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

// jsdom cannot compute contrast, so check the token pairs the components use directly.
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("token contrast", () => {
  const tokensCss = readFileSync("src/styles/tokens.css", "utf8");
  const token = (name: string) =>
    tokensCss.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))?.[1] ?? "";

  it.each([
    ["ok-text", "ok-bg"],
    ["warn", "warn-bg"],
    ["bad", "bad-bg"],
    ["muted", "surface"],
    ["muted", "canvas"],
    ["ink", "canvas"],
    ["on-ink-dim", "ink"],
    ["on-ink-faint", "ink"],
    ["on-ink-soft", "ink"],
  ])("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  // WCAG 1.4.11 sets 3:1, not 4.5:1, for graphical marks such as chart lines.
  it.each([
    ["gcp", "surface"],
    ["aws", "surface"],
    ["local", "surface"],
  ])("chart mark %s on %s is at least 3:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
});
