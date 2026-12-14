const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const count = new Intl.NumberFormat("en-US");

/** Money is a display estimate: cents under $100, whole dollars from $100 up. */
export function formatUsd(amount: number, { perHour = false }: { perHour?: boolean } = {}): string {
  const text = Math.abs(amount) >= 100 ? usdWhole.format(amount) : usd.format(amount);
  return perHour ? `${text}/h` : text;
}

export function formatCount(n: number): string {
  return count.format(n);
}

/** Whole seconds as "45 s", "38 min" or "2 h 5 min". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
