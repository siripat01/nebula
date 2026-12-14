import { describe, expect, it, vi } from "vitest";
import { type ChatState, chatReducer, initialChatState } from "./chat-state";

const problem = { type: "t", title: "Service unavailable", status: 503, detail: "Pending" };
const stats = { ttftMs: 300, tokensPerSecond: 40, outputTokens: 3 };

function streaming(text = ""): ChatState {
  return { kind: "streaming", text, abort: vi.fn() };
}

describe("chatReducer", () => {
  it("starts streaming from every resting state", () => {
    const abort = vi.fn();
    const resting: ChatState[] = [
      initialChatState,
      { kind: "done", text: "old", stats },
      { kind: "stopped", text: "old" },
      { kind: "error", text: "old", problem },
    ];
    for (const from of resting) {
      expect(chatReducer(from, { type: "send", abort })).toEqual({
        kind: "streaming",
        text: "",
        abort,
      });
    }
  });

  it("does not start a second reply while one is streaming", () => {
    const state = streaming("partial");
    expect(chatReducer(state, { type: "send", abort: vi.fn() })).toBe(state);
  });

  it("grows the text with each delta and finishes with the stats", () => {
    let state = chatReducer(initialChatState, { type: "send", abort: vi.fn() });
    state = chatReducer(state, { type: "delta", text: "Hello " });
    state = chatReducer(state, { type: "delta", text: "world" });
    expect(state).toMatchObject({ kind: "streaming", text: "Hello world" });
    expect(chatReducer(state, { type: "done", stats })).toEqual({
      kind: "done",
      text: "Hello world",
      stats,
    });
  });

  it("keeps the partial text when stopped or failed", () => {
    expect(chatReducer(streaming("part"), { type: "stop" })).toEqual({
      kind: "stopped",
      text: "part",
    });
    expect(chatReducer(streaming("part"), { type: "fail", problem })).toEqual({
      kind: "error",
      text: "part",
      problem,
    });
  });

  it("ignores events that arrive after the reply ended", () => {
    const stopped: ChatState = { kind: "stopped", text: "part" };
    expect(chatReducer(stopped, { type: "delta", text: "late" })).toBe(stopped);
    expect(chatReducer(stopped, { type: "done", stats })).toBe(stopped);
    expect(chatReducer(stopped, { type: "fail", problem })).toBe(stopped);
    expect(chatReducer(initialChatState, { type: "stop" })).toBe(initialChatState);
  });
});
