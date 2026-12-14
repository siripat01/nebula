import { badRequest } from "./problem";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

type Page<T> = { items: T[]; nextCursor: string | null };

const encodeCursor = (offset: number) =>
  Buffer.from(JSON.stringify({ o: offset })).toString("base64url");

function decodeCursor(cursor: string): number {
  try {
    const { o } = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { o?: unknown };
    if (typeof o === "number" && Number.isInteger(o) && o >= 0) return o;
  } catch {
    // falls through to the problem below
  }
  throw badRequest("Query parameter 'cursor' is not a cursor returned by this API.");
}

function parseLimit(limit: string | undefined): number {
  if (limit === undefined) return DEFAULT_LIMIT;
  const n = Number(limit);
  if (!/^\d+$/.test(limit) || n < 1 || n > MAX_LIMIT) {
    throw badRequest(`Query parameter 'limit' must be an integer from 1 to ${MAX_LIMIT}.`);
  }
  return n;
}

/** Cursor pagination over a list the caller has already filtered and sorted. */
export function paginate<T>(
  items: readonly T[],
  query: { limit?: string; cursor?: string },
): Page<T> {
  const limit = parseLimit(query.limit);
  const offset = query.cursor === undefined ? 0 : decodeCursor(query.cursor);
  const end = offset + limit;
  return {
    items: items.slice(offset, end),
    nextCursor: end < items.length ? encodeCursor(end) : null,
  };
}

export function parseEnum<T extends string>(
  name: string,
  value: string | undefined,
  allowed: readonly T[],
): T | undefined {
  if (value === undefined) return undefined;
  const match = allowed.find((a) => a === value);
  if (match === undefined) {
    throw badRequest(`Query parameter '${name}' must be one of ${allowed.join(", ")}.`);
  }
  return match;
}
