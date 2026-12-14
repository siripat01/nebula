import { Hono } from "hono";
import type { Deps } from "../deps";
import { workloadsOf } from "../derive";
import type { Workload, WorkloadList, WorkloadPhase } from "../gen";
import { requireProject } from "../lookup";
import { paginate, parseEnum } from "../page";
import { enumOf } from "../spec";

const SORTS: Record<string, (a: Workload, b: Workload) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  "-name": (a, b) => b.name.localeCompare(a.name),
  usdPerHour: (a, b) => a.usdPerHour - b.usdPerHour,
  "-usdPerHour": (a, b) => b.usdPerHour - a.usdPerHour,
};

const PHASES = enumOf<WorkloadPhase>("WorkloadPhase");

export const workloadRoutes = ({ store }: Deps) =>
  new Hono().get("/projects/:project/workloads", (c) => {
    const state = requireProject(store, c.req.param("project"));
    const query = c.req.query();
    const phase = parseEnum("phase", query.phase, PHASES);
    const sortKey = parseEnum("sort", query.sort, Object.keys(SORTS)) ?? "name";
    const compare = SORTS[sortKey] as (a: Workload, b: Workload) => number;

    const rows = workloadsOf(store, state)
      .filter((w) => phase === undefined || w.status.phase === phase)
      .sort((a, b) => compare(a, b) || a.name.localeCompare(b.name));
    return c.json(paginate(rows, query) satisfies WorkloadList);
  });
