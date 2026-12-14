import * as z from "zod/mini";
import { client } from "@/api/gen/client.gen";
import type { Problem } from "@/api/gen/types.gen";

const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number(),
  detail: z.string(),
});

/** Thrown by every API call that does not return 2xx. */
export class ProblemError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(`${problem.title}: ${problem.detail}`);
    this.name = "ProblemError";
    this.problem = problem;
  }
}

const UNREACHABLE: Problem = {
  type: "about:blank",
  title: "Cannot reach the API",
  status: 0,
  detail: "The request did not get a response. Check that the API is running, then try again.",
};

/** Turns whatever the client threw (problem+json body, text, network error) into a Problem. */
export function toProblem(thrown: unknown, response?: Response): Problem {
  if (thrown instanceof ProblemError) return thrown.problem;
  const parsed = problemSchema.safeParse(thrown);
  if (parsed.success) return parsed.data;
  if (response) {
    return {
      type: "about:blank",
      title: response.statusText || `Request failed with status ${response.status}`,
      status: response.status,
      detail: "The API answered with something that is not a problem document.",
    };
  }
  return UNREACHABLE;
}

/** Retrying only helps when the server or the network failed, not when the request was wrong. */
export function isRetryable(error: unknown): boolean {
  return (
    !(error instanceof ProblemError) || error.problem.status === 0 || error.problem.status >= 500
  );
}

/** Configures the generated client so every non-2xx response throws a ProblemError. */
export function installProblemBoundary(): void {
  client.interceptors.error.use(
    (thrown, response) => new ProblemError(toProblem(thrown, response)),
  );
}
