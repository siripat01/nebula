import { describe, expect, it } from "vitest";
import { zDeploymentSpec } from "@/api/gen/zod.gen";
import { defaultValues, type FormValues, formSchema, toSpec } from "./form-schema";

const valid: FormValues = { ...defaultValues, name: "faq-bot" };

function messages(values: Partial<Record<keyof FormValues, unknown>>) {
  const result = formSchema["~standard"].validate({ ...valid, ...values });
  if (result instanceof Promise) throw new Error("schema must validate synchronously");
  return (result.issues ?? []).map((i) => ({
    field: i.path?.map(String).join("."),
    message: i.message,
  }));
}

describe("the new deployment form", () => {
  it("accepts the defaults with a name", () => {
    expect(messages({})).toEqual([]);
  });

  it.each([
    ["", "Enter a name"],
    [
      "Bad_Name",
      "Use lowercase letters, digits and dashes, starting and ending with a letter or digit",
    ],
    [
      "-leading",
      "Use lowercase letters, digits and dashes, starting and ending with a letter or digit",
    ],
    ["a".repeat(64), "Use 63 characters or fewer"],
  ])("rejects the name %j", (name, message) => {
    expect(messages({ name })[0]).toEqual({ field: "name", message });
  });

  it("asks for a model", () => {
    expect(messages({ model: "   " })).toEqual([
      { field: "model", message: "Enter the model to serve" },
    ]);
  });

  it("reports an empty number field as a missing value", () => {
    expect(messages({ ttftP95Ms: Number.NaN })).toEqual([
      { field: "ttftP95Ms", message: "Enter the target in milliseconds" },
    ]);
  });

  it("rejects replica counts the API would refuse", () => {
    expect(messages({ minReplicas: -1 })[0]?.message).toBe("Minimum replicas cannot be negative");
    expect(messages({ maxReplicas: 0, minReplicas: 0 })[0]?.message).toBe(
      "Maximum replicas must be at least 1",
    );
    expect(messages({ minReplicas: 1.5 })[0]?.message).toBe(
      "Minimum replicas must be a whole number",
    );
    expect(messages({ minReplicas: 3, maxReplicas: 2 })).toEqual([
      { field: "maxReplicas", message: "Maximum replicas must be at least the minimum" },
    ]);
  });

  it("reports a bad name and the replica range together", () => {
    expect(
      messages({ name: "Bad_Name", minReplicas: 3, maxReplicas: 2 }).map((m) => m.field),
    ).toEqual(["name", "maxReplicas"]);
  });

  it("only builds specs the contract accepts", () => {
    for (const tier of ["interactive", "batch"] as const) {
      const spec = toSpec({ ...valid, tier, minReplicas: 0, maxReplicas: 1 });
      expect(zDeploymentSpec.safeParse(spec).success).toBe(true);
    }
    expect(messages({ tier: "burst" })).toHaveLength(1);
  });

  it("builds the contract's spec from the fields", () => {
    expect(
      toSpec({
        ...valid,
        tier: "batch",
        pool: "l4-spot",
        minReplicas: 0,
        maxReplicas: 4,
        ttftP95Ms: 1500,
      }),
    ).toEqual({
      name: "faq-bot",
      model: "models/qwen3-8b-support",
      runtime: "vllm",
      tier: "batch",
      pool: "l4-spot",
      replicas: { min: 0, max: 4 },
      slo: { ttftP95Ms: 1500 },
    });
  });
});
