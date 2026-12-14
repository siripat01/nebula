import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { resolveScenario } from "./scenarios";

const scenario = resolveScenario(process.env.NEBULA_MOCK_SCENARIO);
const port = Number(process.env.PORT ?? 4010);

const server = serve({ fetch: createApp({ scenario }).fetch, port }, (info) => {
  console.log(`Nebula mock API on http://localhost:${info.port} (scenario: ${scenario.name})`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
