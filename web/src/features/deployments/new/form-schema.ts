import * as z from "zod/mini";
import type { DeploymentSpec, Tier } from "@/api/gen/types.gen";
import { zDeploymentSpec, zTier } from "@/api/gen/zod.gen";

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

/** The tiers the contract defines, in the order the form offers them. */
export const TIER_OPTIONS = zTier.options.map((value) => ({ value, ...TIERS[value] }));

const spec = zDeploymentSpec.shape;

/**
 * Applies the contract's own rule for a field and words each way it can fail. A rule the API
 * changes (the name pattern, the replica bounds) changes here with it; only the words are the form's.
 */
function contractRule(rule: z.ZodMiniType, words: Partial<Record<string, string>>) {
  return z.check((ctx) => {
    const result = z.safeParse(rule, ctx.value);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.issues.push({
        code: "custom",
        input: ctx.value,
        // Without this the issue aborts the form, and the cross-field check below never runs.
        continue: true,
        message: words[issue.code] ?? issue.message,
      });
    }
  });
}

export const formSchema = z
  .object({
    name: z.string().check(
      z.minLength(1, "Enter a name"),
      contractRule(spec.name, {
        too_big: "Use 63 characters or fewer",
        invalid_format:
          "Use lowercase letters, digits and dashes, starting and ending with a letter or digit",
      }),
    ),
    model: z.string().check(z.trim(), z.minLength(1, "Enter the model to serve")),
    tier: spec.tier,
    pool: z.enum(["l4-ondemand", "l4-spot"]),
    minReplicas: z
      .int("Minimum replicas must be a whole number")
      .check(
        contractRule(spec.replicas.shape.min, { too_small: "Minimum replicas cannot be negative" }),
      ),
    maxReplicas: z.int("Maximum replicas must be a whole number").check(
      contractRule(spec.replicas.shape.max, {
        too_small: "Maximum replicas must be at least 1",
      }),
    ),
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
