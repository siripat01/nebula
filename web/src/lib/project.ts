import { getRouteApi, useSearch } from "@tanstack/react-router";

const layout = getRouteApi("/_project");

/** The project the page is working in. Every page sits under the `_project` layout, which resolves it. */
export const useProject = (): string => layout.useRouteContext({ select: (c) => c.project });

/** The project in the URL, if any. The shell renders even when none resolves, so it reads this one. */
export const useSelectedProject = (): string | undefined =>
  useSearch({ from: "__root__", select: (s) => s.project });
