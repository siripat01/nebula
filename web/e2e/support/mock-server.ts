import process from "node:process";
import { serve } from "@hono/node-server";
import { createApp } from "../../../api/mock/src/app";
import { resolveScenario } from "../../../api/mock/src/scenarios";
import { SCENARIO_HEADER } from "./scenario";

/**
 * One mock process for every e2e scenario. A request names its scenario in the
 * `x-nebula-scenario` header as `name` or `name#key`; each distinct value gets its own
 * app and store, so a spec that creates deployments never changes another spec's data.
 */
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
