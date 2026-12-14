import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** A native select with a drawn chevron: platform keyboard and screen reader behavior for free. */
function NativeSelect({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <span className="relative inline-block">
      <select
        data-slot="native-select"
        className={cn(
          "h-9 w-full appearance-none rounded-md border border-input bg-surface pr-8 pl-3 text-sm text-ink hover:bg-canvas disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </span>
  );
}

export { NativeSelect };
