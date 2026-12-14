import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { parseBody } from "./body";
import type { Deps } from "./deps";
import type { ChatDelta, ChatDone, ChatRequest, Deployment } from "./gen";
import { requireDeployment } from "./lookup";
import { unavailable } from "./problem";
import { validateChatRequest } from "./spec";

const FIRST_TOKEN_MS = 300;
const TOKENS_PER_SECOND = 40;
/** Tokens per frame, cycled, so frames are uneven like a real stream. */
const CHUNK_SIZES = [3, 2, 4, 3];
const MAX_ECHO_CHARS = 120;

/** A canned answer that echoes the last user message. */
function replyFor(deployment: Deployment, request: ChatRequest): string {
  const last = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const echo = last.length > MAX_ECHO_CHARS ? `${last.slice(0, MAX_ECHO_CHARS)}...` : last;
  return (
    `You asked: "${echo}". This is a canned reply from the Nebula mock server, ` +
    `streamed as if ${deployment.name} had produced it. Once the Go API exists it will ` +
    "proxy to vLLM and this text will come from the model. Until then you can use this " +
    "stream to check token pacing, the stop button and the timing numbers."
  );
}

const tokenize = (text: string) => text.match(/\S+\s*/g) ?? [];

export const chatRoutes = ({ store, sleep }: Deps) =>
  new Hono().post("/projects/:project/deployments/:name/chat", async (c) => {
    const { deployment } = requireDeployment(store, c.req.param("project"), c.req.param("name"));
    const request = await parseBody<ChatRequest>(c, validateChatRequest);
    const { phase } = deployment.status;
    if (phase === "Pending" || phase === "Failed") {
      throw unavailable(`Deployment '${deployment.name}' is ${phase} and cannot serve requests.`);
    }

    const tokens = tokenize(replyFor(deployment, request)).slice(0, request.maxTokens);
    const signal = c.req.raw.signal;

    return streamSSE(c, async (stream) => {
      const gone = () => stream.aborted || signal.aborted;
      const startedAt = performance.now();
      let firstTokenAt = startedAt;
      let sent = 0;

      await sleep(FIRST_TOKEN_MS);
      for (let frame = 0; sent < tokens.length; frame++) {
        if (gone()) return;
        const size = CHUNK_SIZES[frame % CHUNK_SIZES.length] ?? 1;
        const chunk = tokens.slice(sent, sent + size);
        const text = chunk.join("");
        if (frame > 0) await sleep((chunk.length * 1000) / TOKENS_PER_SECOND);
        if (gone()) return;
        await stream.writeSSE({
          event: "delta",
          data: JSON.stringify({ text } satisfies ChatDelta),
        });
        if (frame === 0) firstTokenAt = performance.now();
        sent += chunk.length;
      }

      const streamingMs = Math.max(performance.now() - firstTokenAt, 1);
      const done: ChatDone = {
        ttftMs: Math.round(firstTokenAt - startedAt),
        tokensPerSecond: Math.round((Math.max(tokens.length - 1, 0) / streamingMs) * 10_000) / 10,
        outputTokens: tokens.length,
      };
      await stream.writeSSE({ event: "done", data: JSON.stringify(done) });
    });
  });
