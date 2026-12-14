import { describe, expect, it } from "vitest";
import { type ChatState, chatReducer, initialChatState } from "./chat-state";

const problem = { type: "t", title: "Service unavailable", status: 503, detail: "Pending" };
const stats = { ttftMs: 300, tokensPerSecond: 40, outputTokens: 3 };

const streaming = (text = ""): ChatState => ({ kind: "streaming", sent: "q", text });

describe("chatReducer", () => {
  it("starts streaming from every resting state, remembering the prompt", () => {
    const resting: ChatState[] = [
      initialChatState,
      { kind: "done", sent: "old", text: "old", stats },
      { kind: "stopped", sent: "old", text: "old" },
      { kind: "error", sent: "old", text: "old", problem },
    ];
    for (const from of resting) {
      expect(chatReducer(from, { type: "send", prompt: "new" })).toEqual({
        kind: "streaming",
        sent: "new",
        text: "",
      });
    }
  });

  it("does not start a second reply while one is streaming", () => {
    const state = streaming("partial");
    expect(chatReducer(state, { type: "send", prompt: "again" })).toBe(state);
  });

  it("grows the text with each delta and finishes with the stats", () => {
    let state = chatReducer(initialChatState, { type: "send", prompt: "q" });
    state = chatReducer(state, { type: "delta", text: "Hello " });
    state = chatReducer(state, { type: "delta", text: "world" });
    expect(state).toMatchObject({ kind: "streaming", text: "Hello world" });
    expect(chatReducer(state, { type: "done", stats })).toEqual({
      kind: "done",
      sent: "q",
      text: "Hello world",
      stats,
    });
  });

  it("keeps the prompt and the partial text when stopped or failed", () => {
    expect(chatReducer(streaming("part"), { type: "stop" })).toEqual({
      kind: "stopped",
      sent: "q",
      text: "part",
    });
    expect(chatReducer(streaming("part"), { type: "fail", problem })).toEqual({
      kind: "error",
      sent: "q",
      text: "part",
      problem,
    });
  });

  it("ignores events that arrive after the reply ended", () => {
    const stopped: ChatState = { kind: "stopped", sent: "q", text: "part" };
    expect(chatReducer(stopped, { type: "delta", text: "late" })).toBe(stopped);
    expect(chatReducer(stopped, { type: "done", stats })).toBe(stopped);
    expect(chatReducer(stopped, { type: "fail", problem })).toBe(stopped);
    expect(chatReducer(initialChatState, { type: "stop" })).toBe(initialChatState);
  });
});
