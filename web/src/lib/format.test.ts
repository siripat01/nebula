import { describe, expect, it } from "vitest";
import { formatCount, formatDuration, formatUsd } from "./format";

describe("formatUsd", () => {
  it("shows cents under $100", () => {
    expect(formatUsd(4.12)).toBe("$4.12");
    expect(formatUsd(61.4)).toBe("$61.40");
    expect(formatUsd(0)).toBe("$0.00");
  });
  it("drops cents from $100 up and groups thousands", () => {
    expect(formatUsd(412)).toBe("$412");
    expect(formatUsd(1000)).toBe("$1,000");
  });
  it("appends /h for a rate", () => {
    expect(formatUsd(1.06, { perHour: true })).toBe("$1.06/h");
  });
});

describe("formatCount", () => {
  it("groups thousands", () => expect(formatCount(1840)).toBe("1,840"));
});

describe("formatDuration", () => {
  it.each([
    [45, "45 s"],
    [38 * 60, "38 min"],
    [3600, "1 h"],
    [2 * 3600 + 5 * 60, "2 h 5 min"],
    [-3, "0 s"],
  ])("%d s is %s", (seconds, text) => expect(formatDuration(seconds)).toBe(text));
});
