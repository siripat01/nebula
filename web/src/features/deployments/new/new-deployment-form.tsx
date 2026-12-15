import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  createDeploymentMutation,
  listDeploymentsQueryKey,
  listWorkloadsQueryKey,
} from "@/api/gen/@tanstack/react-query.gen";
import type { Placement } from "@/api/gen/types.gen";
import { NumberField } from "@/components/number-field";
import { Panel } from "@/components/panel";
import { ProblemState } from "@/components/problem-state";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatUsd } from "@/lib/format";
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
  fingerprint: string;
  minReplicas: number;
  maxReplicas: number;
}

function previewCost(preview: Preview | undefined, stale: boolean): string | undefined {
  if (!preview) return undefined;
  const { minReplicas, maxReplicas, placement } = preview;
  // The preview prices the replicas the deployment starts with: the minimum, but at least one.
  const perReplica = placement.chosen.usdPerHour / Math.max(minReplicas, 1);
  const cost = formatUsd(perReplica * maxReplicas, { perHour: true });
  const noun = maxReplicas === 1 ? "replica" : "replicas";
  return `Up to ${cost} at ${maxReplicas} ${noun}${stale ? ", out of date" : ""}`;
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
    const fingerprint = JSON.stringify(getValues());
    dryRun.mutate(
      { path: { project }, query: { dryRun: true }, body: toSpec(values) },
      {
        onSuccess: (data) => {
          if (isPlacement(data)) {
            setPreview({
              placement: data,
              fingerprint,
              minReplicas: values.minReplicas,
              maxReplicas: values.maxReplicas,
            });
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
          if (isPlacement(created)) return;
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
          toast({
            title: `Deployment ${created.name} created`,
            description: `Placed on ${created.cluster} · ${formatUsd(created.usdPerHour, { perHour: true })}`,
          });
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
      <Panel>
        <form
          noValidate
          onSubmit={handleSubmit(runPreview)}
          aria-label="Deployment settings"
          className="flex flex-col gap-4"
        >
          <Field
            label="Name"
            hint="Lowercase letters, digits and dashes."
            error={errors.name?.message}
          >
            {(control) => (
              <Input {...control} autoComplete="off" spellCheck={false} {...register("name")} />
            )}
          </Field>
          <Field label="Model" error={errors.model?.message}>
            {(control) => (
              <Input {...control} autoComplete="off" spellCheck={false} {...register("model")} />
            )}
          </Field>
          <p className="text-[13px] text-muted">Served with vLLM.</p>
          <Field label="Tier" hint={TIERS[tier].hint}>
            {(control) => (
              <NativeSelect {...control} {...register("tier")}>
                {TIER_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="GPU pool" hint={POOLS.find((p) => p.value === pool)?.hint}>
            {(control) => (
              <NativeSelect {...control} {...register("pool")}>
                {POOLS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <div className="grid grid-cols-2 items-start gap-4">
            <Field label="Minimum replicas" error={errors.minReplicas?.message}>
              {(props) => (
                <Controller
                  control={control}
                  name="minReplicas"
                  render={({ field }) => (
                    <NumberField
                      {...props}
                      {...field}
                      onValueChange={field.onChange}
                      min={0}
                      decrementLabel="Fewer minimum replicas"
                      incrementLabel="More minimum replicas"
                    />
                  )}
                />
              )}
            </Field>
            <Field
              label="Maximum replicas"
              hint={previewCost(preview, stale)}
              error={errors.maxReplicas?.message}
            >
              {(props) => (
                <Controller
                  control={control}
                  name="maxReplicas"
                  render={({ field }) => (
                    <NumberField
                      {...props}
                      {...field}
                      onValueChange={field.onChange}
                      min={1}
                      decrementLabel="Fewer maximum replicas"
                      incrementLabel="More maximum replicas"
                    />
                  )}
                />
              )}
            </Field>
          </div>
          <Field
            label="Time to first token target (ms)"
            hint="The 95th percentile the deployment should stay under."
            error={errors.ttftP95Ms?.message}
          >
            {(control) => (
              <Input
                {...control}
                type="number"
                inputMode="numeric"
                {...register("ttftP95Ms", { valueAsNumber: true })}
              />
            )}
          </Field>
          <Button type="submit" className="self-start" disabled={dryRun.isPending}>
            {dryRun.isPending ? "Checking placement" : "Preview placement"}
          </Button>
        </form>
      </Panel>

      <Panel title="Placement">
        <div aria-live="polite" className="flex flex-col gap-4">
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
      </Panel>
    </div>
  );
}
