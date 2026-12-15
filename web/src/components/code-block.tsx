import { Check, Copy } from "lucide-react";
import { Tabs } from "radix-ui";
import { useEffect, useState } from "react";
import { ScrollRegion } from "@/components/scroll-region";

interface CodeBlockProps {
  label: string;
  tabs: { id: string; label: string; code: string }[];
}

const COPIED_MS = 2_000;

export function CodeBlock({ label, tabs }: CodeBlockProps) {
  const [active, setActive] = useState(tabs[0]?.id);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);

  async function copy() {
    const code = tabs.find((tab) => tab.id === active)?.code;
    if (code === undefined) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
  }

  return (
    <Tabs.Root
      value={active}
      onValueChange={(next) => {
        setActive(next);
        setCopied(false);
      }}
      className="overflow-hidden rounded-[10px] border border-ink bg-ink"
    >
      <div className="flex items-center border-b border-white/10 bg-white/5 pr-1.5 pl-1">
        <Tabs.List aria-label={label} className="flex">
          {tabs.map((tab) => (
            <Tabs.Trigger
              key={tab.id}
              value={tab.id}
              className="-mb-px cursor-pointer border-b-2 border-transparent px-2.5 py-2 text-[13px] text-on-ink-dim outline-offset-0 hover:text-on-ink focus-visible:outline-on-ink data-[state=active]:border-on-ink data-[state=active]:font-medium data-[state=active]:text-on-ink"
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <button
          type="button"
          onClick={() => void copy()}
          className="ml-auto inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-md border border-white/25 px-2 py-0.5 text-[13px] font-medium text-on-ink-soft outline-offset-0 hover:text-on-ink focus-visible:outline-on-ink"
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          {copied ? "Copied" : "Copy"}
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
        {copied ? "Copied" : ""}
      </span>
    </Tabs.Root>
  );
}
