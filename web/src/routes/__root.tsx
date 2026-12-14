import { createRootRouteWithContext } from "@tanstack/react-router";
import * as z from "zod/mini";
import { AppShell } from "@/components/app-shell";
import type { RouterContext } from "@/router";

const searchSchema = z.object({ project: z.optional(z.string()) });

export const Route = createRootRouteWithContext<RouterContext>()({
  validateSearch: searchSchema,
  component: AppShell,
});
