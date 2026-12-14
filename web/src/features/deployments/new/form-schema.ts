import * as z from "zod/mini";
import type { DeploymentSpec, Tier } from "@/api/gen/types.gen";

/**
 * The contract names a GPU pool as a free string and has no endpoint that lists them, so the
 * pools the console offers live here until the API grows one.
 */
export const POOLS = [
  { value: "l4-ondemand", label: "L4 on-demand", hint: "Never reclaimed. Costs more." },
  { value: "l4-spot", label: "L4 spot", hint: "Cheaper. The cloud can reclaim it." },
] as const;

export const TIERS: Record<Tier, { label: string; hint: string }> = {
  interactive: { label: "Interactive", hint: "Answers requests as they arrive" },
  batch: { label: "Batch", hint: "Works through queued requests, can scale to zero" },
};

// `name` mirrors the contract's pattern and length for DeploymentSpec.name.
export const formSchema = z
  .object({
    name: z
      .string()
      .check(
        z.minLength(1, "Enter a name"),
        z.maxLength(63, "Use 63 characters or fewer"),
        z.regex(
          /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/,
          "Use lowercase letters, digits and dashes, starting and ending with a letter or digit",
        ),
      ),
    model: z.string().check(z.trim(), z.minLength(1, "Enter the model to serve")),
    tier: z.enum(["interactive", "batch"]),
    pool: z.enum(["l4-ondemand", "l4-spot"]),
    minReplicas: z
      .int("Minimum replicas must be a whole number")
      .check(z.gte(0, "Minimum replicas cannot be negative")),
    maxReplicas: z
      .int("Maximum replicas must be a whole number")
      .check(z.gte(1, "Maximum replicas must be at least 1")),
    ttftP95Ms: z
      .number("Enter the target in milliseconds")
      .check(z.gt(0, "Target must be above 0")),
  })
  .check(
    z.refine((v) => v.minReplicas <= v.maxReplicas, {
      path: ["maxReplicas"],
      error: "Maximum replicas must be at least the minimum",
    }),
  );

export type FormValues = z.infer<typeof formSchema>;

export const defaultValues: FormValues = {
  name: "",
  model: "models/qwen3-8b-support",
  tier: "interactive",
  pool: "l4-ondemand",
  minReplicas: 1,
  maxReplicas: 2,
  ttftP95Ms: 800,
};

/** The one place form fields become the contract's DeploymentSpec. */
export function toSpec(values: FormValues): DeploymentSpec {
  return {
    name: values.name,
    model: values.model,
    runtime: "vllm",
    tier: values.tier,
    pool: values.pool,
    replicas: { min: values.minReplicas, max: values.maxReplicas },
    slo: { ttftP95Ms: values.ttftP95Ms },
  };
}
