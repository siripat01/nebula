import { Hono } from "hono";
import type { Deps } from "../deps";
import type { ProjectList } from "../gen";
import { paginate } from "../page";

export const projectRoutes = ({ store }: Deps) =>
  new Hono().get("/projects", (c) => {
    const all = [...store.projects.values()].map((s) => s.project);
    return c.json(paginate(all, c.req.query()) satisfies ProjectList);
  });
