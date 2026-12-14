import { Hono } from "hono";
import { parseBody } from "../body";
import type { Deps } from "../deps";
import { clusterOf } from "../derive";
import type {
  Deployment,
  DeploymentList,
  DeploymentSpec,
  Metric,
  MetricSeries,
  Placement,
} from "../gen";
import { requireDeployment, requireProject } from "../lookup";
import { metricSeries, WINDOW_MINUTES, type Window } from "../metrics";
import { paginate, parseEnum } from "../page";
import { placeDeployment } from "../placement";
import { badRequest, conflict, unavailable } from "../problem";
import { enumOf, validateDeploymentSpec } from "../spec";
import { addDeployment, markReady, POOL_USD_PER_GPU_HOUR } from "../store";

export const READY_AFTER_MS = 5000;
const METRICS = enumOf<Metric>("Metric");
const WINDOWS = Object.keys(WINDOW_MINUTES) as Window[];

function checkSpec(spec: DeploymentSpec) {
  if (spec.replicas.min > spec.replicas.max) {
    throw badRequest("replicas.min must not be greater than replicas.max.");
  }
  if (!(spec.pool in POOL_USD_PER_GPU_HOUR)) {
    throw badRequest(
      `Unknown pool '${spec.pool}'. Use one of: ${Object.keys(POOL_USD_PER_GPU_HOUR).join(", ")}.`,
    );
  }
}

export const deploymentRoutes = ({ store, sleep, now }: Deps) =>
  new Hono()
    .get("/projects/:project/deployments", (c) => {
      const { deployments } = requireProject(store, c.req.param("project"));
      return c.json(paginate(deployments, c.req.query()) satisfies DeploymentList);
    })
    .post("/projects/:project/deployments", async (c) => {
      const projectName = c.req.param("project");
      const state = requireProject(store, projectName);
      const dryRun = parseEnum("dryRun", c.req.query("dryRun"), ["true", "false"]) === "true";
      const spec = await parseBody<DeploymentSpec>(c, validateDeploymentSpec);
      checkSpec(spec);
      if (state.deployments.some((d) => d.name === spec.name)) {
        throw conflict(`Deployment '${spec.name}' already exists in project '${projectName}'.`);
      }
      const placement = placeDeployment(
        store.clusters.map((c) => clusterOf(store, c)),
        spec,
      );
      if (!placement) {
        throw unavailable(`No connected spoke has free GPUs for pool '${spec.pool}'.`);
      }
      if (dryRun) return c.json(placement satisfies Placement);

      const created = addDeployment(store, projectName, spec, placement);
      const body = structuredClone(created) satisfies Deployment;
      void sleep(READY_AFTER_MS).then(() => markReady(store, projectName, spec.name));
      return c.json(body, 201);
    })
    .get("/projects/:project/deployments/:name", (c) => {
      const { deployment } = requireDeployment(store, c.req.param("project"), c.req.param("name"));
      return c.json(deployment satisfies Deployment);
    })
    .get("/projects/:project/deployments/:name/metrics", (c) => {
      const { deployment } = requireDeployment(store, c.req.param("project"), c.req.param("name"));
      const query = c.req.query();
      const metric = parseEnum("metric", query.metric, METRICS);
      if (metric === undefined) {
        throw badRequest(`Query parameter 'metric' must be one of ${METRICS.join(", ")}.`);
      }
      const window = parseEnum("window", query.window, WINDOWS) ?? "1h";
      return c.json(metricSeries(deployment, metric, window, now()) satisfies MetricSeries);
    });
