import { RadioGroup } from "radix-ui";
import { useId } from "react";

interface SegmentedOption<T extends string> {
  value: T | undefined;
  label: string;
  count?: number;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T | undefined;
  options: readonly SegmentedOption<T>[];
  onValueChange(next: T | undefined): void;
}

// Radio values are option positions, so the "All" option (value undefined) needs no sentinel string.
export function Segmented<T extends string>({
  label,
  value,
  options,
  onValueChange,
}: SegmentedProps<T>) {
  const labelId = useId();
  const selected = options.findIndex((option) => option.value === value);
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <span id={labelId}>{label}</span>
      <RadioGroup.Root
        aria-labelledby={labelId}
        value={selected < 0 ? "" : String(selected)}
        onValueChange={(next) => onValueChange(options[Number(next)]?.value)}
        className="inline-flex flex-wrap rounded-lg border border-rule bg-canvas p-0.5"
      >
        {options.map((option, index) => (
          <RadioGroup.Item
            key={option.label}
            value={String(index)}
            aria-label={option.count === undefined ? undefined : `${option.label}, ${option.count}`}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-muted outline-offset-0 hover:text-ink data-[state=checked]:bg-surface data-[state=checked]:font-medium data-[state=checked]:text-ink data-[state=checked]:shadow-[0_1px_2px_rgb(15_23_42/0.12)]"
          >
            {option.label}
            {option.count !== undefined && (
              <span aria-hidden className="tnum text-xs text-muted">
                {option.count}
              </span>
            )}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
