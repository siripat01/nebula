import { describe, expect, it } from "vitest";
import { isRetryable, ProblemError, toProblem } from "./problem";

const problem = { type: "t", title: "Not found", status: 404, detail: "No such deployment." };

describe("toProblem", () => {
  it("passes a problem+json body through", () => {
    expect(toProblem(problem)).toEqual(problem);
  });
  it("unwraps a ProblemError", () => {
    expect(toProblem(new ProblemError(problem))).toEqual(problem);
  });
  it("describes a non-problem response by its status", () => {
    const out = toProblem("<html>", new Response("x", { status: 502, statusText: "Bad Gateway" }));
    expect(out).toMatchObject({ title: "Bad Gateway", status: 502 });
  });
  it("describes a network failure as an unreachable API", () => {
    expect(toProblem(new TypeError("fetch failed")).title).toBe("Cannot reach the API");
  });
});

describe("isRetryable", () => {
  it("retries server and network failures but not client errors", () => {
    expect(isRetryable(new ProblemError({ ...problem, status: 503 }))).toBe(true);
    expect(isRetryable(new ProblemError({ ...problem, status: 0 }))).toBe(true);
    expect(isRetryable(new ProblemError(problem))).toBe(false);
  });
});
