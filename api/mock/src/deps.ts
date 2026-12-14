import type { Store } from "./store";

/** What a route needs besides the request: the store and the two sources of time. */
export type Deps = {
  store: Store;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};
