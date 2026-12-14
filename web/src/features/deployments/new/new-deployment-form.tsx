import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  createDeploymentMutation,
  listDeploymentsQueryKey,
  listWorkloadsQueryKey,
} from "@/api/gen/@tanstack/react-query.gen";
import type { Placement } from "@/api/gen/types.gen";
import { ProblemState } from "@/components/problem-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toProblem } from "@/lib/problem";
import { Field } from "./field";
import {
  defaultValues,
  type FormValues,
  formSchema,
  POOLS,
  TIER_OPTIONS,
  TIERS,
  toSpec,
} from "./form-schema";
import { PlacementPreview } from "./placement-preview";

interface Preview {
  placement: Placement;
  /** The form as it was when the preview ran, to tell when the answer has gone out of date. */
  fingerprint: string;
}

const isPlacement = (data: object): data is Placement => "chosen" in data;

export function NewDeploymentForm({ project }: { project: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Preview | undefined>();

  const form = useForm<FormValues>({
    resolver: standardSchemaResolver(formSchema),
    defaultValues,
    mode: "onTouched",
  });
  const { register, handleSubmit, control, getValues, setError, formState } = form;
  const { errors } = formState;
  const current = JSON.stringify(useWatch({ control }));
  const stale = preview !== undefined && preview.fingerprint !== current;

  const dryRun = useMutation(createDeploymentMutation());
  const create = useMutation(createDeploymentMutation());
  const failure = create.error ?? dryRun.error;
  const problem = failure ? toProblem(failure) : undefined;

  function fail(error: unknown) {
    if (toProblem(error).status === 409) {
      setError("name", { type: "server", message: "A deployment with this name already exists" });
    }
  }

  function runPreview(values: FormValues) {
    create.reset();
    // Taken now, not when the answer arrives: edits made while the dry run is pending make it stale.
    const fingerprint = JSON.stringify(getValues());
    dryRun.mutate(
      { path: { project }, query: { dryRun: true }, body: toSpec(values) },
      {
        onSuccess: (data) => {
          if (isPlacement(data)) {
            setPreview({ placement: data, fingerprint });
          }
        },
        onError: fail,
      },
    );
  }

  function runCreate(values: FormValues) {
    dryRun.reset();
    create.mutate(
      { path: { project }, body: toSpec(values) },
      {
        onSuccess: async (created) => {
          // A create answers with the Deployment; only a dry run answers with a Placement.
          if (isPlacement(created)) return;
          // Wait for the lists so the new row is there the moment they are shown.
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: listDeploymentsQueryKey({ path: { project } }),
              refetchType: "all",
            }),
            queryClient.invalidateQueries({
              queryKey: listWorkloadsQueryKey({ path: { project } }),
              refetchType: "all",
            }),
          ]);
          await navigate({
            to: "/deployments/$name",
            params: { name: created.name },
            search: { project, tab: "summary" },
          });
        },
        onError: fail,
      },
    );
  }

  const tier = useWatch({ control, name: "tier" });
  const pool = useWatch({ control, name: "pool" });

  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form
        noValidate
        onSubmit={handleSubmit(runPreview)}
        aria-label="Deployment settings"
        className="flex flex-col gap-4 rounded-lg border border-rule bg-surface p-5"
      >
        <Field
          label="Name"
          hint="Lowercase letters, digits and dashes."
          error={errors.name?.message}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              {...register("name")}
            />
          )}
        </Field>
        <Field label="Model" error={errors.model?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              {...register("model")}
            />
          )}
        </Field>
        <p className="text-[13px] text-muted">Served with vLLM.</p>
        <Field label="Tier" hint={TIERS[tier].hint}>
          {({ id, describedBy }) => (
            <NativeSelect id={id} aria-describedby={describedBy} {...register("tier")}>
              {TIER_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="GPU pool" hint={POOLS.find((p) => p.value === pool)?.hint}>
          {({ id, describedBy }) => (
            <NativeSelect id={id} aria-describedby={describedBy} {...register("pool")}>
              {POOLS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Minimum replicas" error={errors.minReplicas?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                aria-invalid={invalid}
                aria-describedby={describedBy}
                {...register("minReplicas", { valueAsNumber: true })}
              />
            )}
          </Field>
          <Field label="Maximum replicas" error={errors.maxReplicas?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                aria-invalid={invalid}
                aria-describedby={describedBy}
                {...register("maxReplicas", { valueAsNumber: true })}
              />
            )}
          </Field>
        </div>
        <Field
          label="Time to first token target (ms)"
          hint="The 95th percentile the deployment should stay under."
          error={errors.ttftP95Ms?.message}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              aria-invalid={invalid}
              aria-describedby={describedBy}
              {...register("ttftP95Ms", { valueAsNumber: true })}
            />
          )}
        </Field>
        <Button type="submit" className="self-start" disabled={dryRun.isPending}>
          {dryRun.isPending ? "Checking placement" : "Preview placement"}
        </Button>
      </form>

      <section
        aria-labelledby="placement-heading"
        className="rounded-lg border border-rule bg-surface p-5"
      >
        <h2 id="placement-heading" className="font-display text-base font-semibold">
          Placement
        </h2>
        <div aria-live="polite" className="mt-3 flex flex-col gap-4">
          {problem && <ProblemState problem={problem} />}
          {preview ? (
            <>
              <PlacementPreview placement={preview.placement} stale={stale} />
              <div>
                <Button disabled={stale || create.isPending} onClick={handleSubmit(runCreate)}>
                  {create.isPending ? "Creating" : "Create deployment"}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">
              Preview placement to see which cluster would run this and what it costs per hour.
              Nothing is created until you choose Create.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
