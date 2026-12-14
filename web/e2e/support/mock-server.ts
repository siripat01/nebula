import process from "node:process";
import { serve } from "@hono/node-server";
import { createApp } from "../../../api/mock/src/app";
import { resolveScenario } from "../../../api/mock/src/scenarios";
import { SCENARIO_HEADER } from "./scenario";

const apps = new Map<string, ReturnType<typeof createApp>>();

function appFor(header: string | null) {
  const value = header ?? "healthy";
  const existing = apps.get(value);
  if (existing) return existing;
  const created = createApp({ scenario: resolveScenario(value.split("#")[0]) });
  apps.set(value, created);
  return created;
}

const port = Number(process.env.PORT ?? 4288);
serve({ fetch: (request) => appFor(request.headers.get(SCENARIO_HEADER)).fetch(request), port });
console.log(`Nebula e2e mock on http://localhost:${port}`);
