import { Minus, Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

interface NumberFieldProps
  extends Omit<ComponentProps<"input">, "type" | "onChange" | "value" | "min" | "max" | "step"> {
  value: number;
  onValueChange(next: number): void;
  min?: number;
  max?: number;
  step?: number;
  decrementLabel: string;
  incrementLabel: string;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const STEP_BUTTON =
  "grid w-8 shrink-0 cursor-pointer place-items-center bg-canvas text-muted outline-offset-[-2px] hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

export function NumberField({
  value,
  onValueChange,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  decrementLabel,
  incrementLabel,
  className,
  ...rest
}: NumberFieldProps) {
  const current = Number.isNaN(value) ? min : value;
  const canDecrement = Number.isNaN(value) || value > min;
  const canIncrement = Number.isNaN(value) || value < max;
  // Arrow keys and the buttons both step from the shown value and stop at the bounds.
  const stepBy = (direction: 1 | -1) =>
    onValueChange(
      clamp(Number.isFinite(current) ? current + direction * step : direction * step, min, max),
    );

  return (
    <div
      className={cn(
        "inline-flex h-9 w-fit overflow-hidden rounded-md border border-input bg-surface has-[input[aria-invalid=true]]:border-bad",
        className,
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={decrementLabel}
        disabled={!canDecrement}
        onClick={() => stepBy(-1)}
        className={STEP_BUTTON}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        {...rest}
        type="number"
        inputMode="numeric"
        value={Number.isNaN(value) ? "" : value}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        onChange={(event) => onValueChange(event.target.valueAsNumber)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          stepBy(event.key === "ArrowUp" ? 1 : -1);
        }}
        className="tnum w-14 [appearance:textfield] border-x border-input bg-surface text-center text-sm font-medium text-ink outline-offset-[-2px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={incrementLabel}
        disabled={!canIncrement}
        onClick={() => stepBy(1)}
        className={STEP_BUTTON}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
