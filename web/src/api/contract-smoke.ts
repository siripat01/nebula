import type { Deployment } from "./gen";

// Throwaway: fails `pnpm typecheck` when the contract renames these fields.
export const burn = (d: Deployment): [number, string] => [d.usdPerHour, d.status.phase];
