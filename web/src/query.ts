import {
  CancelledError,
  type EnsureQueryDataOptions,
  QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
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

/**
 * What a route loader calls to start a query. It resolves with cached data at once and refetches
 * stale data in the background.
 *
 * A fetch with no observer is cancelled when the first observer to join it unsubscribes. React
 * StrictMode does exactly that once in development (mount, unmount, mount), which would fail the
 * loader with a CancelledError. The remaining observer refetches, so asking again joins that fetch.
 */
export async function loadQuery<TData, TError, TKey extends QueryKey>(
  client: QueryClient,
  options: EnsureQueryDataOptions<TData, TError, TData, TKey>,
): Promise<TData> {
  const load = () => client.ensureQueryData({ ...options, revalidateIfStale: true });
  try {
    return await load();
  } catch (error) {
    if (error instanceof CancelledError) return load();
    throw error;
  }
}
