export const round2 = (n: number) => Math.round(n * 100) / 100;
/** Money in the contract is USD rounded to 4 decimals. */
export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
