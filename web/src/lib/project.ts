import { getRouteApi, useSearch } from "@tanstack/react-router";

const layout = getRouteApi("/_project");

export const useProject = (): string => layout.useRouteContext({ select: (c) => c.project });

export const useSelectedProject = (): string | undefined =>
  useSearch({ from: "__root__", select: (s) => s.project });
