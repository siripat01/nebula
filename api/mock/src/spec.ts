import { fileURLToPath } from "node:url";
import SwaggerParser from "@apidevtools/swagger-parser";
import { Ajv, type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";

export const SPEC_PATH = fileURLToPath(new URL("../../openapi.yaml", import.meta.url));

/** The contract with every `$ref` resolved. The mock validates requests against it. */
export const spec = (await SwaggerParser.dereference(SPEC_PATH)) as {
  components: { schemas: Record<string, object> };
  paths: Record<string, unknown>;
};

export function createAjv(): Ajv {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  return ajv;
}

const ajv = createAjv();

function schemaOf(name: string): object {
  const schema = spec.components.schemas[name];
  if (!schema) throw new Error(`openapi.yaml has no schema ${name}`);
  return schema;
}

export const validateDeploymentSpec: ValidateFunction = ajv.compile(schemaOf("DeploymentSpec"));
export const validateChatRequest: ValidateFunction = ajv.compile(schemaOf("ChatRequest"));
export const errorsText = (v: ValidateFunction) => ajv.errorsText(v.errors, { dataVar: "body" });

/** The allowed values of a string-enum schema in the contract. */
export function enumOf<T extends string>(schemaName: string): readonly T[] {
  const values = (schemaOf(schemaName) as { enum?: T[] }).enum;
  if (!values) throw new Error(`openapi.yaml schema ${schemaName} is not an enum`);
  return values;
}
