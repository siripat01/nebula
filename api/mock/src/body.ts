import type { ValidateFunction } from "ajv";
import type { Context } from "hono";
import { badRequest } from "./problem";
import { errorsText } from "./spec";

/** Parses and validates a JSON request body against a contract schema. */
export async function parseBody<T>(c: Context, validate: ValidateFunction): Promise<T> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw badRequest("The request body is not valid JSON.");
  }
  if (!validate(body)) throw badRequest(errorsText(validate));
  return body as T;
}
