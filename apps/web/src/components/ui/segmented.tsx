import { ToggleGroup } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  description?: string;
}

/** A small exclusive choice (format, aspect ratio, view mode). */
export function Segmented<T extends string>({
  value,
  onValueChange,
  options,
  label,
  className,
  disabled,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const binary = options.length === 2;
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      disabled={disabled}
      onValueChange={(v) => v && onValueChange(v as T)}
      aria-label={label}
      className={cn(
        "relative inline-flex rounded-control border border-rule-strong bg-well p-0.5",
        className,
      )}
    >
      {binary && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-chip border border-blue bg-panel-2 transition-transform duration-(--dur-base) ease-out motion-reduce:transition-none",
            value === options[1]?.value && "translate-x-full",
          )}
        />
      )}
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          aria-label={o.description ? o.label + ", " + o.description : o.label}
          className={cn(
            "relative inline-flex min-h-8 items-center justify-center gap-2 rounded-chip px-3 text-left type-label text-text-2 hover:text-text data-[state=on]:text-text pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-45",
            binary ? "min-w-0 flex-1" : "data-[state=on]:bg-panel-2",
            o.description && "min-h-11 justify-start px-2 sm:px-3",
          )}
        >
          {o.icon}
          <span>
            {o.label}
            {o.description && <span className="block type-meta text-text-2">{o.description}</span>}
          </span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
