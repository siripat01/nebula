import { afterEach, describe, expect, it, vi } from "vitest";
import { ProblemError } from "@/lib/problem";
import { parseChatEvent, readFrames, streamChat } from "./sse";

const encoder = new TextEncoder();

function bodyOf(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect<T>(source: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of source) out.push(item);
  return out;
}

const request = {
  project: "p",
  name: "d",
  request: { messages: [] },
  signal: new AbortController().signal,
};

afterEach(() => vi.unstubAllGlobals());

describe("readFrames", () => {
  it("joins a frame that arrives in pieces and splits frames that arrive together", async () => {
    const frames = await collect(
      readFrames(
        bodyOf("event: delta\nda", 'ta: {"text":"a"}\n\nevent: delta\ndata: {"text":"b"}\n\n'),
      ),
    );
    expect(frames.map((f) => f.data)).toEqual(['{"text":"a"}', '{"text":"b"}']);
  });

  it("accepts CRLF line endings and skips comments", async () => {
    const frames = await collect(
      readFrames(bodyOf(": keep-alive\r\n\r\nevent: done\r\ndata: {}\r\n\r\n")),
    );
    expect(frames).toEqual([{ event: "done", data: "{}" }]);
  });

  it("accepts a CRLF that is split between two chunks", async () => {
    const frames = await collect(
      readFrames(
        bodyOf('event: delta\r\ndata: {"text":"a"}\r', "\n\r", "\nevent: done\ndata: {}\n\n"),
      ),
    );
    expect(frames).toEqual([
      { event: "delta", data: '{"text":"a"}' },
      { event: "done", data: "{}" },
    ]);
  });

  it("accepts a lone CR as a line ending, even at the end of the stream", async () => {
    const frames = await collect(
      readFrames(bodyOf('event: delta\rdata: {"text":"a"}\r\revent: done\rdata: {}\r\r')),
    );
    expect(frames.map((f) => f.event)).toEqual(["delta", "done"]);
  });

  it("does not yield a last frame that the stream ends without terminating", async () => {
    const frames = await collect(
      readFrames(bodyOf('event: delta\ndata: {"text":"a"}\n\nevent: done\ndata: {"a":1}')),
    );
    expect(frames.map((f) => f.event)).toEqual(["delta"]);
  });

  it("yields a last frame that ends with the blank line", async () => {
    const frames = await collect(readFrames(bodyOf('event: done\ndata: {"a":1}\n\n')));
    expect(frames).toEqual([{ event: "done", data: '{"a":1}' }]);
  });

  it("does not split a multi-byte character across chunks", async () => {
    const bytes = encoder.encode('data: {"text":"€"}\n\n');
    const euro = bytes.indexOf(0xe2);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, euro + 1));
        controller.enqueue(bytes.slice(euro + 1));
        controller.close();
      },
    });
    const [frame] = await collect(readFrames(body));
    expect(frame?.data).toBe('{"text":"€"}');
  });
});

describe("parseChatEvent", () => {
  it("parses delta and done data into the contract's shapes", () => {
    expect(parseChatEvent({ event: "delta", data: '{"text":"hi"}' })).toEqual({
      kind: "delta",
      text: "hi",
    });
    expect(
      parseChatEvent({
        event: "done",
        data: '{"ttftMs":312,"tokensPerSecond":41.8,"outputTokens":180}',
      }),
    ).toEqual({ kind: "done", stats: { ttftMs: 312, tokensPerSecond: 41.8, outputTokens: 180 } });
  });

  it("ignores events it does not know", () => {
    expect(parseChatEvent({ event: "ping", data: "x" })).toBeUndefined();
  });

  it("rejects data that does not match the contract", () => {
    expect(() => parseChatEvent({ event: "delta", data: '{"text":5}' })).toThrow(ProblemError);
    expect(() => parseChatEvent({ event: "done", data: "{}" })).toThrow(ProblemError);
    expect(() => parseChatEvent({ event: "delta", data: "<b>" })).toThrow(ProblemError);
  });
});

describe("streamChat", () => {
  it("yields deltas then done", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            bodyOf(
              'event: delta\ndata: {"text":"Hi "}\n\n',
              'event: delta\ndata: {"text":"there"}\n\n',
              'event: done\ndata: {"ttftMs":1,"tokensPerSecond":2,"outputTokens":2}\n\n',
            ),
            { headers: { "Content-Type": "text/event-stream" } },
          ),
        ),
    );
    const events = await collect(streamChat(request));
    expect(events.map((e) => e.kind)).toEqual(["delta", "delta", "done"]);
  });

  it("throws the problem when the server answers with an error", async () => {
    const problem = {
      type: "t",
      title: "Service unavailable",
      status: 503,
      detail: "Deployment 'd' is Pending.",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(problem), {
          status: 503,
          headers: { "Content-Type": "application/problem+json" },
        }),
      ),
    );
    await expect(collect(streamChat(request))).rejects.toMatchObject({ problem });
  });

  it("treats a done event without its blank line as a stream that ended before done", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            bodyOf('event: done\ndata: {"ttftMs":312,"tokensPerSecond":41.8,"outputTokens":180}'),
          ),
        ),
    );
    await expect(collect(streamChat(request))).rejects.toThrow(/closed before the reply finished/);
  });

  it("treats a stream that ends before done as a failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(bodyOf('event: delta\ndata: {"text":"Hi"}\n\n'))),
    );
    await expect(collect(streamChat(request))).rejects.toThrow(/closed before the reply finished/);
  });
});
