import type { ChatDone, Problem } from "@/api/gen/types.gen";

/**
 * One reply's life. Each variant carries only what is true in it, so a stopped reply has no stats.
 * `sent` is the prompt the reply answers, which a retry sends again whatever the textarea says now.
 */
export type ChatState =
  | { kind: "idle" }
  | { kind: "streaming"; sent: string; text: string }
  | { kind: "done"; sent: string; text: string; stats: ChatDone }
  | { kind: "stopped"; sent: string; text: string }
  | { kind: "error"; sent: string; text: string; problem: Problem };

export type ChatAction =
  | { type: "send"; prompt: string }
  | { type: "delta"; text: string }
  | { type: "done"; stats: ChatDone }
  | { type: "stop" }
  | { type: "fail"; problem: Problem };

export const initialChatState: ChatState = { kind: "idle" };

/**
 * Anything that is not legal in the current state is ignored, so a late event from a reply the
 * user already stopped cannot change what is on screen.
 */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "send":
      return state.kind === "streaming"
        ? state
        : { kind: "streaming", sent: action.prompt, text: "" };
    case "delta":
      return state.kind === "streaming" ? { ...state, text: state.text + action.text } : state;
    case "done":
      return state.kind === "streaming"
        ? { kind: "done", sent: state.sent, text: state.text, stats: action.stats }
        : state;
    case "stop":
      return state.kind === "streaming"
        ? { kind: "stopped", sent: state.sent, text: state.text }
        : state;
    case "fail":
      return state.kind === "streaming"
        ? { kind: "error", sent: state.sent, text: state.text, problem: action.problem }
        : state;
  }
}
