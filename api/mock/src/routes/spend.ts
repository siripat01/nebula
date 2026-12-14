import { Hono } from "hono";
import type { Deps } from "../deps";
import { spendOf } from "../derive";
import type { SpendSummary } from "../gen";
import { requireProject } from "../lookup";

export const spendRoutes = ({ store }: Deps) =>
  new Hono().get("/projects/:project/spend/summary", (c) => {
    const state = requireProject(store, c.req.param("project"));
    return c.json(spendOf(store, state) satisfies SpendSummary);
  });
