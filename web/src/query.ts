import { QueryClient } from "@tanstack/react-query";
import { isRetryable } from "@/lib/problem";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2_000,
      retry: (failureCount, error) => failureCount < 1 && isRetryable(error),
      retryDelay: 500,
    },
  },
});

/** Spread into a live query: refetch every 5 s while the tab is visible, never in the background. */
export const livePolling = {
  refetchInterval: 5_000,
  refetchIntervalInBackground: false,
} as const;
