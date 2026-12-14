import type { ValidateFunction } from "ajv";
import { describe, expect, it } from "vitest";
import { SCENARIO_NAMES, type ScenarioName } from "../src/scenarios";
import { createAjv, spec } from "../src/spec";
import { API, appFor, get, newDeployment, PROJECT, parseSse, post, serverAt } from "./helpers";

type MediaType = { schema?: object };
type OperationObject = {
  operationId: string;
  responses: Record<string, { content?: Record<string, MediaType> }>;
};

const ajv = createAjv();
const validators = new WeakMap<object, ValidateFunction>();
function validatorFor(schema: object): ValidateFunction {
  let v = validators.get(schema);
  if (!v) {
    v = ajv.compile(schema);
    validators.set(schema, v);
  }
  return v;
}

/** Every operation the contract defines, keyed by `METHOD path`. */
const operations = new Map<string, OperationObject>();
for (const [path, item] of Object.entries(spec.paths)) {
  for (const [method, op] of Object.entries(item as Record<string, OperationObject>)) {
    if (op.operationId) operations.set(`${method.toUpperCase()} ${path}`, op);
  }
}

type Case = {
  /** Contract path template, so the case maps to an operation. */
  op: string;
  method: "GET" | "POST";
  url: string;
  body?: unknown;
};

const CHAT_BODY = { messages: [{ role: "user", content: "How do I reset my password?" }] };

const cases = (n: string): Case[] => [
  { op: "/api/v1/projects", method: "GET", url: `${API}/projects` },
  { op: "/api/v1/projects", method: "GET", url: `${API}/projects?limit=0` },
  {
    op: "/api/v1/projects/{project}/spend/summary",
    method: "GET",
    url: `${PROJECT}/spend/summary`,
  },
  {
    op: "/api/v1/projects/{project}/spend/summary",
    method: "GET",
    url: `${API}/projects/nope/spend/summary`,
  },
  { op: "/api/v1/clusters", method: "GET", url: `${API}/clusters` },
  { op: "/api/v1/clusters", method: "GET", url: `${API}/clusters?limit=1` },
  { op: "/api/v1/projects/{project}/workloads", method: "GET", url: `${PROJECT}/workloads` },
  {
    op: "/api/v1/projects/{project}/workloads",
    method: "GET",
    url: `${PROJECT}/workloads?phase=Running&sort=-usdPerHour&limit=2`,
  },
  {
    op: "/api/v1/projects/{project}/workloads",
    method: "GET",
    url: `${PROJECT}/workloads?phase=Bogus`,
  },
  { op: "/api/v1/projects/{project}/deployments", method: "GET", url: `${PROJECT}/deployments` },
  {
    op: "/api/v1/projects/{project}/deployments",
    method: "GET",
    url: `${API}/projects/nope/deployments`,
  },
  {
    op: "/api/v1/projects/{project}/deployments",
    method: "POST",
    url: `${PROJECT}/deployments?dryRun=true`,
    body: newDeployment(`dry-${n}`),
  },
  {
    op: "/api/v1/projects/{project}/deployments",
    method: "POST",
    url: `${PROJECT}/deployments`,
    body: newDeployment(`made-${n}`),
  },
  {
    op: "/api/v1/projects/{project}/deployments",
    method: "POST",
    url: `${PROJECT}/deployments`,
    body: newDeployment(`made-${n}`),
  },
  {
    op: "/api/v1/projects/{project}/deployments",
    method: "POST",
    url: `${PROJECT}/deployments`,
    body: { name: "Bad_Name" },
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}",
    method: "GET",
    url: `${PROJECT}/deployments/support-bot`,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}",
    method: "GET",
    url: `${PROJECT}/deployments/nope`,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/metrics",
    method: "GET",
    url: `${PROJECT}/deployments/support-bot/metrics?metric=ttft_p95_ms&window=15m`,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/metrics",
    method: "GET",
    url: `${PROJECT}/deployments/support-bot/metrics?metric=replicas`,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/metrics",
    method: "GET",
    url: `${PROJECT}/deployments/support-bot/metrics`,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/chat",
    method: "POST",
    url: `${PROJECT}/deployments/nightly-summarizer/chat`,
    body: CHAT_BODY,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/chat",
    method: "POST",
    url: `${PROJECT}/deployments/nope/chat`,
    body: CHAT_BODY,
  },
  {
    op: "/api/v1/projects/{project}/deployments/{name}/chat",
    method: "POST",
    url: `${PROJECT}/deployments/nightly-summarizer/chat`,
    body: { messages: [] },
  },
];

const eventSchemas = {
  delta: spec.components.schemas.ChatDelta as object,
  done: spec.components.schemas.ChatDone as object,
};

/** Frames are `delta`* then exactly one `done`, each event's JSON valid for its schema. */
function expectEventStream(text: string) {
  const frames = parseSse(text);
  expect(frames.at(-1)?.event).toBe("done");
  expect(frames.filter((f) => f.event === "done")).toHaveLength(1);
  for (const frame of frames) {
    const schema = eventSchemas[frame.event as keyof typeof eventSchemas];
    expect(schema, `unknown event '${frame.event}'`).toBeDefined();
    const validate = validatorFor(schema);
    expect(validate(frame.data), ajv.errorsText(validate.errors)).toBe(true);
  }
}

/**
 * `NEBULA_CONTRACT_BASE_URL=http://localhost:4010 pnpm --filter @nebula/mock test` runs the same
 * cases against a server that is already running, in the scenario `NEBULA_MOCK_SCENARIO` names
 * (default healthy). The create cases write to that server, so run them against a throwaway one.
 */
const baseUrl = process.env.NEBULA_CONTRACT_BASE_URL;
const runningScenario = (process.env.NEBULA_MOCK_SCENARIO ?? "healthy") as ScenarioName;
const scenariosUnderTest: readonly ScenarioName[] = baseUrl ? [runningScenario] : SCENARIO_NAMES;

describe.each(scenariosUnderTest)("contract: %s scenario", (scenario) => {
  const app = baseUrl ? serverAt(baseUrl) : appFor(scenario);

  it("has a request case for every operation in the contract", () => {
    const covered = new Set(cases(scenario).map((c) => `${c.method} ${c.op}`));
    const missing = [...operations.keys()].filter((key) => !covered.has(key));
    expect(missing).toEqual([]);
  });

  it.each(cases(scenario).map((c) => [`${c.method} ${c.url}`, c] as const))(
    "%s answers as the contract says",
    async (_label, c) => {
      const op = operations.get(`${c.method} ${c.op}`);
      expect(op, `no operation ${c.method} ${c.op} in openapi.yaml`).toBeDefined();

      const res = c.method === "GET" ? await get(app, c.url) : await post(app, c.url, c.body);

      const documented = op?.responses[String(res.status)];
      expect(
        documented,
        `status ${res.status} is not documented for ${op?.operationId}`,
      ).toBeDefined();

      const mediaType = (res.headers.get("content-type") ?? "").split(";")[0] ?? "";
      const media = documented?.content?.[mediaType];
      expect(
        media,
        `content type '${mediaType}' is not documented for ${res.status}`,
      ).toBeDefined();

      if (mediaType === "text/event-stream") {
        expectEventStream(await res.text());
        return;
      }
      const body = await res.json();
      const validate = validatorFor(media?.schema ?? {});
      expect(validate(body), ajv.errorsText(validate.errors)).toBe(true);
    },
  );
});
