import { createRootRouteWithContext } from "@tanstack/react-router";
import * as z from "zod/mini";
import { AppShell } from "@/components/app-shell";
import type { RouterContext } from "@/router";

// The project lives in the URL (`?project=`), not in a path segment: every page keeps the
// route layout in plan.md, and a shared link restores the project like any other search param.
const searchSchema = z.object({ project: z.optional(z.string()) });

export const Route = createRootRouteWithContext<RouterContext>()({
  validateSearch: searchSchema,
  component: AppShell,
});
