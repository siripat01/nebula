import type { Hono } from "hono";
import { createApp } from "../src/app";
import { type ScenarioName, scenarios } from "../src/scenarios";

export const noSleep = async () => {};

export const appFor = (name: ScenarioName, sleep: (ms: number) => Promise<void> = noSleep): Hono =>
  createApp({ scenario: scenarios[name], sleep });

export const API = "/api/v1";
export const PROJECT = `${API}/projects/support-assistant`;

export function send(
  app: Hono,
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
) {
  return app.request(path, {
    method,
    signal,
    headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const get = (app: Hono, path: string) => send(app, "GET", path);
export const post = (app: Hono, path: string, body: unknown) => send(app, "POST", path, body);

export type SseFrame = { event: string; data: unknown };

/** Parses `event:`/`data:` frames separated by blank lines. */
export function parseSse(text: string): SseFrame[] {
  return text
    .split("\n\n")
    .filter((block) => block.trim() !== "")
    .map((block) => {
      const lines = block.split("\n");
      const event = lines.find((l) => l.startsWith("event: "))?.slice("event: ".length);
      const data = lines.find((l) => l.startsWith("data: "))?.slice("data: ".length);
      if (event === undefined || data === undefined)
        throw new Error(`malformed SSE frame: ${block}`);
      return { event, data: JSON.parse(data) };
    });
}

export const newDeployment = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  model: "models/qwen3-8b-support",
  runtime: "vllm",
  tier: "interactive",
  pool: "l4-ondemand",
  replicas: { min: 1, max: 2 },
  slo: { ttftP95Ms: 800 },
  ...overrides,
});
