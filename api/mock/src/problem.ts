import type { Problem } from "./gen";

const TYPE_BASE = "https://nebula.example.com/problems";

/** An error that becomes an `application/problem+json` response at the HTTP boundary. */
export class ProblemError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.detail);
  }
}

export const badRequest = (detail: string) =>
  new ProblemError({
    type: `${TYPE_BASE}/invalid-request`,
    title: "Invalid request",
    status: 400,
    detail,
  });

export const notFound = (detail: string) =>
  new ProblemError({ type: `${TYPE_BASE}/not-found`, title: "Not found", status: 404, detail });

export const conflict = (detail: string) =>
  new ProblemError({ type: `${TYPE_BASE}/conflict`, title: "Already exists", status: 409, detail });

export const unavailable = (detail: string) =>
  new ProblemError({
    type: `${TYPE_BASE}/unavailable`,
    title: "Service unavailable",
    status: 503,
    detail,
  });

export const internal = () =>
  new ProblemError({
    type: `${TYPE_BASE}/internal`,
    title: "Internal error",
    status: 500,
    detail: "Something went wrong on the server.",
  });

export function problemResponse(problem: Problem): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: { "Content-Type": "application/problem+json" },
  });
}
