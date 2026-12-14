import { useSearch } from "@tanstack/react-router";

/** The project in the URL (`?project=`), or undefined until the root route resolves one. */
export function useProject(): string | undefined {
  return useSearch({ from: "__root__", select: (s) => s.project });
}
