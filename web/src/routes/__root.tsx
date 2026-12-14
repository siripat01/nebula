import { createRootRouteWithContext, redirect } from "@tanstack/react-router";
import * as z from "zod/mini";
import { listProjectsOptions } from "@/api/gen/@tanstack/react-query.gen";
import { AppShell } from "@/components/app-shell";
import type { RouterContext } from "@/router";

// The project lives in the URL (`?project=`), not in a path segment: every page keeps the
// route layout in plan.md, and a shared link restores the project like any other search param.
const searchSchema = z.object({ project: z.optional(z.string()) });

export const Route = createRootRouteWithContext<RouterContext>()({
  validateSearch: searchSchema,
  beforeLoad: async ({ context, search, location }) => {
    if (search.project) return;
    // Pick the first project. If the API is down, carry on without one; the shell degrades.
    const projects = await context.queryClient
      .ensureQueryData(listProjectsOptions())
      .catch(() => undefined);
    const first = projects?.items[0]?.name;
    if (first) {
      throw redirect({
        to: location.pathname,
        search: { ...location.search, project: first },
        replace: true,
      });
    }
  },
  component: AppShell,
});
