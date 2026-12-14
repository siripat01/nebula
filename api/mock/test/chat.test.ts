import { describe, expect, it } from "vitest";
import type { ChatDelta, ChatDone } from "../src/gen";
import { appFor, PROJECT, parseSse, send } from "./helpers";

const chat = (name: string, body: unknown, app = appFor("healthy"), signal?: AbortSignal) =>
  send(app, "POST", `${PROJECT}/deployments/${name}/chat`, body, signal);

const ask = (content: string, extra: object = {}) => ({
  messages: [{ role: "user", content }],
  ...extra,
});

describe("chatDeployment", () => {
  it("streams text/event-stream with no caching", async () => {
    const res = await chat("support-bot", ask("hi"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("sends several delta frames that rebuild a reply echoing the last user message, then one done", async () => {
    const res = await chat("support-bot", {
      messages: [
        { role: "user", content: "first" },
        { role: "assistant", content: "ok" },
        { role: "user", content: "reset my password" },
      ],
    });
    const frames = parseSse(await res.text());
    const deltas = frames.filter((f) => f.event === "delta").map((f) => (f.data as ChatDelta).text);
    expect(deltas.length).toBeGreaterThanOrEqual(3);
    expect(deltas.join("")).toContain("reset my password");
    expect(frames.at(-1)?.event).toBe("done");
    expect(frames.filter((f) => f.event === "done")).toHaveLength(1);
  });

  it("reports the number of tokens it sent, and honors maxTokens", async () => {
    const res = await chat("support-bot", ask("hi", { maxTokens: 5 }));
    const frames = parseSse(await res.text());
    const text = frames
      .filter((f) => f.event === "delta")
      .map((f) => (f.data as ChatDelta).text)
      .join("");
    const done = frames.at(-1)?.data as ChatDone;
    expect(done.outputTokens).toBe(5);
    expect(text.trim().split(/\s+/)).toHaveLength(5);
  });

  it("paces first token at about 300 ms and then about 40 tokens a second", async () => {
    const waits: number[] = [];
    const app = appFor("healthy", async (ms) => void waits.push(ms));
    const frames = parseSse(await (await chat("support-bot", ask("hi"), app)).text());
    const deltas = frames.filter((f) => f.event === "delta").map((f) => (f.data as ChatDelta).text);
    const tokensAfterFirstFrame = deltas.slice(1).join("").trim().split(/\s+/).length;

    expect(waits[0]).toBe(300);
    expect(waits.slice(1).reduce((a, b) => a + b, 0)).toBeCloseTo(tokensAfterFirstFrame * 25);
  });

  it("stops writing when the client disconnects", async () => {
    const controller = new AbortController();
    let calls = 0;
    const app = appFor("healthy", async () => {
      if (++calls === 3) controller.abort();
    });
    const res = await chat("support-bot", ask("hi"), app, controller.signal);
    const text = await res.text().catch(() => "");
    expect(text).not.toContain("event: done");
    expect(calls).toBeLessThan(6);
  });

  it("answers 404, 400 and 503 as problems before any stream starts", async () => {
    expect((await chat("nope", ask("hi"))).status).toBe(404);
    expect((await chat("support-bot", { messages: [] })).status).toBe(400);
    const degraded = await chat("support-bot", ask("hi"), appFor("degraded"));
    expect(degraded.status).toBe(503);
    expect(degraded.headers.get("content-type")).toContain("application/problem+json");
  });
});
