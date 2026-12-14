import { Hono } from "hono";
import { chatRoutes } from "./chat";
import type { Deps } from "./deps";
import { internal, notFound, ProblemError, problemResponse } from "./problem";
import { clusterRoutes } from "./routes/clusters";
import { deploymentRoutes } from "./routes/deployments";
import { projectRoutes } from "./routes/projects";
import { spendRoutes } from "./routes/spend";
import { workloadRoutes } from "./routes/workloads";
import type { Scenario } from "./scenarios";

type Options = {
  scenario: Scenario;
  /** Replaced in tests so latency and stream pacing cost no wall-clock time. */
  sleep?: Deps["sleep"];
  now?: Deps["now"];
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createApp({ scenario, sleep = realSleep, now = Date.now }: Options): Hono {
  const deps: Deps = { store: scenario.seed(), sleep, now };
  const app = new Hono();

  // The only place a scenario is consulted. Routes never branch on it.
  app.use("/api/*", async (_c, next) => {
    if (scenario.latencyMs > 0) await sleep(scenario.latencyMs);
    if (scenario.failure) return problemResponse(scenario.failure);
    await next();
  });

  app.route(
    "/api/v1",
    new Hono()
      .route("/", projectRoutes(deps))
      .route("/", spendRoutes(deps))
      .route("/", clusterRoutes(deps))
      .route("/", workloadRoutes(deps))
      .route("/", deploymentRoutes(deps))
      .route("/", chatRoutes(deps)),
  );

  app.notFound((c) =>
    problemResponse(notFound(`No route for ${c.req.method} ${c.req.path}.`).problem),
  );
  app.onError((err) => {
    if (err instanceof ProblemError) return problemResponse(err.problem);
    console.error(err);
    return problemResponse(internal().problem);
  });
  return app;
}
