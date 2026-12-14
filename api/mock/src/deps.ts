import type { Store } from "./store";

export type Deps = {
  store: Store;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};
