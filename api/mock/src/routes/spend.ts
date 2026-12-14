import { Hono } from "hono";
import type { Deps } from "../deps";
import type { SpendSummary } from "../gen";
import { requireProject } from "../lookup";

export const spendRoutes = ({ store }: Deps) =>
  new Hono().get("/projects/:project/spend/summary", (c) => {
    const { spend } = requireProject(store, c.req.param("project"));
    return c.json(spend satisfies SpendSummary);
  });
