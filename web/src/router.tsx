import type { QueryClient } from "@tanstack/react-query";
import { createRouter, useRouter } from "@tanstack/react-router";
import { ProblemState } from "@/components/problem-state";
import { toProblem } from "@/lib/problem";
import { routeTree } from "./routeTree.gen";

export interface RouterContext {
  queryClient: QueryClient;
}

function RouteError({ error }: { error: unknown }) {
  const router = useRouter();
  return <ProblemState problem={toProblem(error)} onRetry={() => router.invalidate()} />;
}

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultErrorComponent: RouteError,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
