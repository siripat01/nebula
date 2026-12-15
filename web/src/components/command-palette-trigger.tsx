import { Search } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { cn, ON_INK_CONTROL } from "@/lib/utils";

const CommandPalette = lazy(() =>
  import("./command-palette").then((m) => ({ default: m.CommandPalette })),
);

const onMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export function CommandPaletteTrigger() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((was) => !was);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setOpen(true)}
        className={cn(
          ON_INK_CONTROL,
          "flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-left text-sm text-on-ink-dim",
        )}
      >
        <Search className="size-4" aria-hidden />
        Search
        <kbd aria-hidden className="ml-auto font-sans text-xs text-on-ink-faint">
          {onMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      {open && (
        <Suspense fallback={null}>
          <CommandPalette onClose={close} fallbackFocus={trigger} />
        </Suspense>
      )}
    </>
  );
}
