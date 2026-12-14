import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** A small state label. Only for real state (DESIGN.md section 8): never decoration. */
const chipVariants = cva(
  "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-chip border px-1.5 type-meta [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "border-rule-strong text-text-2",
        rough: "border-[color-mix(in_oklab,var(--blue)_45%,transparent)] bg-blue-wash text-blue",
        key: "border-[color-mix(in_oklab,var(--red)_45%,transparent)] bg-red-wash text-red",
        done: "border-[color-mix(in_oklab,var(--green)_45%,transparent)] bg-green-wash text-green",
        waiting:
          "border-[color-mix(in_oklab,var(--amber)_50%,transparent)] bg-amber-wash text-amber",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface ChipProps extends ComponentProps<"span">, VariantProps<typeof chipVariants> {}

export function Chip({ className, tone, ...props }: ChipProps) {
  return <span className={cn(chipVariants({ tone }), className)} {...props} />;
}
