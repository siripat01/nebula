import { useEffect, useReducer, useRef, useState } from "react";
import type { Deployment } from "@/api/gen/types.gen";
import { ProblemState } from "@/components/problem-state";
import { Button } from "@/components/ui/button";
import { toProblem } from "@/lib/problem";
import { chatReducer, initialChatState } from "./chat-state";
import { streamChat } from "./sse";

const STARTER_PROMPT = "In two sentences, why do GPU workloads scale to zero when idle?";

const unavailableReason = (d: Deployment): string | undefined =>
  d.status.phase === "Ready"
    ? undefined
    : `${d.name} is ${d.status.phase.toLowerCase()}: ${d.status.message}. The playground works once it is Ready.`;

function statusLine(kind: ReturnType<typeof chatReducer>["kind"]): string {
  switch (kind) {
    case "idle":
      return "";
    case "streaming":
      return "Streaming the reply";
    case "done":
      return "Reply finished";
    case "stopped":
      return "Stopped. The partial reply is kept.";
    case "error":
      return "The reply failed";
  }
}

export function Playground({ deployment, project }: { deployment: Deployment; project: string }) {
  const [prompt, setPrompt] = useState(STARTER_PROMPT);
  const [sent, setSent] = useState<string | undefined>();
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // The latest stop handle, so leaving the page ends a reply that is still streaming.
  const abortRef = useRef<(() => void) | undefined>(undefined);
  abortRef.current = state.kind === "streaming" ? state.abort : undefined;
  useEffect(() => () => abortRef.current?.(), []);

  const blocked = unavailableReason(deployment);
  const streaming = state.kind === "streaming";

  // Send and Stop are different elements, so swapping them would drop keyboard focus to the page.
  // When the action button had focus, the new one takes it.
  const actions = useRef<HTMLDivElement>(null);
  const actionHadFocus = useRef(false);
  const trackFocus = {
    onFocus: () => {
      actionHadFocus.current = true;
    },
    onBlur: () => {
      actionHadFocus.current = false;
    },
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `streaming` is the swap this effect follows
  useEffect(() => {
    if (actionHadFocus.current && document.activeElement === document.body) {
      actions.current?.querySelector("button")?.focus();
    }
  }, [streaming]);

  async function send() {
    const content = prompt.trim();
    if (!content || streaming || blocked) return;
    const controller = new AbortController();
    setSent(content);
    dispatch({ type: "send", abort: () => controller.abort() });
    try {
      const events = streamChat({
        project,
        name: deployment.name,
        request: { messages: [{ role: "user", content }] },
        signal: controller.signal,
      });
      for await (const event of events) {
        if (controller.signal.aborted) return;
        dispatch(
          event.kind === "delta"
            ? { type: "delta", text: event.text }
            : { type: "done", stats: event.stats },
        );
      }
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: "fail", problem: toProblem(error) });
    }
  }

  function stop() {
    if (state.kind !== "streaming") return;
    state.abort();
    dispatch({ type: "stop" });
  }

  return (
    <section aria-labelledby="playground-title" className="grid gap-4">
      <h2 id="playground-title" className="sr-only">
        Playground
      </h2>
      {blocked && (
        <p
          role="note"
          className="rounded-lg border border-rule bg-warn-bg px-4 py-3 text-sm text-warn"
        >
          {blocked}
        </p>
      )}
      <form
        className="rounded-lg border border-rule bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label htmlFor="prompt" className="text-sm font-medium">
          Prompt
        </label>
        <textarea
          id="prompt"
          value={prompt}
          rows={3}
          disabled={Boolean(blocked)}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void send();
            }
          }}
          className="mt-1.5 block w-full resize-y rounded-md border border-input bg-surface px-3 py-2 text-sm disabled:opacity-60"
        />
        <div ref={actions} className="mt-3 flex items-center gap-3">
          {streaming ? (
            // A separate key makes Stop its own element. If React reused the Send button, the click that
            // stops the reply would turn it back into a submit button before the browser's default
            // action ran, and the form would send the prompt again.
            <Button key="stop" type="button" variant="outline" onClick={stop} {...trackFocus}>
              Stop
            </Button>
          ) : (
            <Button
              key="send"
              type="submit"
              disabled={Boolean(blocked) || prompt.trim() === ""}
              {...trackFocus}
            >
              Send
            </Button>
          )}
          <span className="text-[13px] text-muted">Ctrl or Cmd with Enter also sends.</span>
        </div>
      </form>

      <section
        aria-labelledby="reply-title"
        className="rounded-lg border border-rule bg-surface p-4"
        aria-busy={streaming}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="reply-title" className="font-display text-base font-semibold">
            Reply
          </h3>
          <p role="status" className="text-[13px] text-muted">
            {statusLine(state.kind)}
          </p>
        </div>
        {sent && <p className="mt-2 text-[13px] text-muted">You asked: {sent}</p>}
        {state.kind === "idle" ? (
          <p className="mt-3 text-sm text-muted">The reply appears here as it is written.</p>
        ) : (
          <>
            <p data-testid="reply" className="mt-3 text-sm leading-relaxed whitespace-pre-wrap">
              {state.text}
            </p>
            {streaming && state.text === "" && (
              <p className="mt-3 text-sm text-muted motion-safe:animate-pulse">
                Waiting for the first token…
              </p>
            )}
          </>
        )}
        {state.kind === "done" && (
          <dl className="tnum mt-4 flex flex-wrap gap-x-8 gap-y-1 border-t border-rule pt-3 text-sm">
            <div>
              <dt className="text-muted">Time to first token</dt>
              <dd className="font-medium">{state.stats.ttftMs} ms</dd>
            </div>
            <div>
              <dt className="text-muted">Speed</dt>
              <dd className="font-medium">{state.stats.tokensPerSecond} tokens/s</dd>
            </div>
            <div>
              <dt className="text-muted">Length</dt>
              <dd className="font-medium">{state.stats.outputTokens} tokens</dd>
            </div>
          </dl>
        )}
        {state.kind === "error" && (
          <div className="mt-4">
            <ProblemState problem={state.problem} onRetry={() => void send()} />
          </div>
        )}
      </section>
    </section>
  );
}
