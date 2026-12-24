import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// The shared look of a control on the ink sidebar, code block or toast. Callers add the resting
// text colour.
export const ON_INK_CONTROL =
  "cursor-pointer outline-offset-0 hover:text-on-ink focus-visible:outline-on-ink";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
