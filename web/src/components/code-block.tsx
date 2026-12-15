import { Check, Copy } from "lucide-react";
import { Tabs } from "radix-ui";
import { useEffect, useState } from "react";
import { ScrollRegion } from "@/components/scroll-region";
import { cn, ON_INK_CONTROL } from "@/lib/utils";

export interface CodeTab {
  id: string;
  label: string;
  code: string;
}

interface CodeBlockProps {
  label: string;
  tabs: readonly [CodeTab, ...CodeTab[]];
}

type CopyState = "idle" | "copied" | "failed";

const RESET_MS = 2_000;
const COPY_TEXT: Record<CopyState, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Copy failed",
};

export function CodeBlock({ label, tabs }: CodeBlockProps) {
  const [active, setActive] = useState(tabs[0].id);
  const [copy, setCopy] = useState<CopyState>("idle");

  useEffect(() => {
    if (copy === "idle") return;
    const id = setTimeout(() => setCopy("idle"), RESET_MS);
    return () => clearTimeout(id);
  }, [copy]);

  async function copyCode() {
    const { code } = tabs.find((tab) => tab.id === active) ?? tabs[0];
    try {
      await navigator.clipboard.writeText(code);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <Tabs.Root
      value={active}
      onValueChange={(next) => {
        setActive(next);
        setCopy("idle");
      }}
      className="overflow-hidden rounded-[10px] border border-ink bg-ink"
    >
      <div className="flex items-center border-b border-white/10 bg-white/5 pr-1.5 pl-1">
        <Tabs.List aria-label={label} className="flex">
          {tabs.map((tab) => (
            <Tabs.Trigger
              key={tab.id}
              value={tab.id}
              className={cn(
                ON_INK_CONTROL,
                "-mb-px border-b-2 border-transparent px-2.5 py-2 text-[13px] text-on-ink-dim data-[state=active]:border-on-ink data-[state=active]:font-medium data-[state=active]:text-on-ink",
              )}
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <button
          type="button"
          onClick={() => void copyCode()}
          className={cn(
            ON_INK_CONTROL,
            "ml-auto inline-flex min-h-6 items-center gap-1.5 rounded-md border border-white/25 px-2 py-0.5 text-[13px] font-medium text-on-ink-soft",
          )}
        >
          {copy === "copied" ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          {COPY_TEXT[copy]}
        </button>
      </div>
      {tabs.map((tab) => (
        <Tabs.Content key={tab.id} value={tab.id} className="outline-none">
          <ScrollRegion label={`${tab.label} example`} className="overflow-auto">
            <pre className="m-0 px-4 py-3.5 font-mono text-[13px] leading-[1.6] text-on-ink-soft">
              <code>{tab.code}</code>
            </pre>
          </ScrollRegion>
        </Tabs.Content>
      ))}
      <span role="status" className="sr-only">
        {copy === "idle" ? "" : COPY_TEXT[copy]}
      </span>
    </Tabs.Root>
  );
}
