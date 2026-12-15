import { CircleCheck, X } from "lucide-react";
import { Toast } from "radix-ui";
import { useSyncExternalStore } from "react";

interface ToastInput {
  title: string;
  description?: string;
}

interface ToastItem extends ToastInput {
  id: number;
}

const DURATION_MS = 5_000;

// The store is a module so `toast()` can be called from a mutation callback, outside any component.
let items: readonly ToastItem[] = [];
let nextId = 0;
const listeners = new Set<() => void>();

function set(next: readonly ToastItem[]) {
  items = next;
  for (const listener of listeners) listener();
}

export function toast(input: ToastInput) {
  set([...items, { ...input, id: nextId++ }]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => items);
  return (
    <Toast.Provider duration={DURATION_MS} label="Notification">
      {current.map((item) => (
        <Toast.Root
          key={item.id}
          type="background"
          // Radix announces the text itself, through a polite live region it adds to the body. A
          // live-off status keeps the toast named as a status in the page without a second announcement.
          role="status"
          aria-live="off"
          defaultOpen
          onOpenChange={(open) => {
            if (!open) set(items.filter((other) => other.id !== item.id));
          }}
          className="flex items-center gap-2.5 rounded-[10px] border border-ink bg-ink py-2.5 pr-2.5 pl-3 text-on-ink shadow-[0_8px_24px_-10px_rgb(15_23_42/0.35)] motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in motion-safe:data-[state=open]:slide-in-from-bottom-2"
        >
          <CircleCheck className="size-4 shrink-0 text-ok-bg" aria-hidden />
          <div className="min-w-0">
            <Toast.Title className="font-medium">{item.title}</Toast.Title>
            {item.description && (
              <Toast.Description className="text-[13px] text-on-ink-dim">
                {item.description}
              </Toast.Description>
            )}
          </div>
          <Toast.Close
            aria-label="Dismiss"
            className="ml-auto grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-on-ink-soft outline-offset-0 hover:text-on-ink focus-visible:outline-on-ink"
          >
            <X className="size-3.5" aria-hidden />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed right-0 bottom-0 z-50 m-0 flex w-[390px] max-w-full list-none flex-col gap-2 p-4 outline-none" />
    </Toast.Provider>
  );
}
