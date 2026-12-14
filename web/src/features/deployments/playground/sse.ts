import type {
  ChatDelta,
  ChatDeploymentData,
  ChatDone,
  ChatRequest,
  Problem,
} from "@/api/gen/types.gen";
import { zChatDelta, zChatDone } from "@/api/gen/zod.gen";
import { ProblemError, toProblem } from "@/lib/problem";

export type ChatEvent = ({ kind: "delta" } & ChatDelta) | { kind: "done"; stats: ChatDone };

interface SseFrame {
  event: string;
  data: string;
}

/** The three line endings the format allows (CRLF, CR, LF), as the LF the splitter looks for. */
const toLf = (text: string) => text.replace(/\r\n?/g, "\n");

export async function* readFrames(body: ReadableStream<Uint8Array>): AsyncGenerator<SseFrame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // A CR at the end of a chunk may be half of a CRLF, so it waits for the next chunk.
  let heldCr = false;
  const append = (text: string) => {
    const joined = (heldCr ? "\r" : "") + text;
    heldCr = joined.endsWith("\r");
    buffer += toLf(heldCr ? joined.slice(0, -1) : joined);
  };
  // Only a block ended by a blank line is an event. A partial block left when the stream ends is dropped.
  function* drain(): Generator<SseFrame> {
    for (let end = buffer.indexOf("\n\n"); end !== -1; end = buffer.indexOf("\n\n")) {
      const frame = parseFrame(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
      if (frame) yield frame;
    }
  }
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      append(decoder.decode(value, { stream: true }));
      yield* drain();
    }
    if (heldCr) buffer += "\n";
    yield* drain();
  } finally {
    reader.releaseLock();
  }
}

function parseFrame(block: string): SseFrame | undefined {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length === 0 ? undefined : { event, data: data.join("\n") };
}

const badReply = (detail: string): ProblemError =>
  new ProblemError({
    type: "about:blank",
    title: "Unexpected reply",
    status: 0,
    detail,
  });

export function parseChatEvent(frame: SseFrame): ChatEvent | undefined {
  if (frame.event !== "delta" && frame.event !== "done") return undefined;
  let json: unknown;
  try {
    json = JSON.parse(frame.data);
  } catch {
    throw badReply(`The ${frame.event} event did not contain JSON.`);
  }
  if (frame.event === "delta") {
    const parsed = zChatDelta.safeParse(json);
    if (!parsed.success) throw badReply("A delta event did not have text.");
    return { kind: "delta", text: parsed.data.text };
  }
  const parsed = zChatDone.safeParse(json);
  if (!parsed.success) throw badReply("The done event did not have timing numbers.");
  return { kind: "done", stats: parsed.data };
}

const CHAT_URL: ChatDeploymentData["url"] = "/api/v1/projects/{project}/deployments/{name}/chat";

interface StreamChatOptions {
  project: string;
  name: string;
  request: ChatRequest;
  signal: AbortSignal;
}

// Plain fetch, not the generated SSE client: that client retries by re-sending the request.
export async function* streamChat({
  project,
  name,
  request,
  signal,
}: StreamChatOptions): AsyncGenerator<ChatEvent> {
  const url = CHAT_URL.replace("{project}", encodeURIComponent(project)).replace(
    "{name}",
    encodeURIComponent(name),
  );
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) throw new ProblemError(await readProblem(response));
  if (!response.body) throw badReply("The server sent no body.");

  let finished = false;
  for await (const frame of readFrames(response.body)) {
    const event = parseChatEvent(frame);
    if (!event) continue;
    if (event.kind === "done") finished = true;
    yield event;
  }
  if (!finished) throw badReply("The connection closed before the reply finished.");
}

async function readProblem(response: Response): Promise<Problem> {
  const text = await response.text();
  try {
    return toProblem(JSON.parse(text), response);
  } catch {
    return toProblem(text, response);
  }
}
