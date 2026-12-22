import { Check } from "lucide-react";
import { Checkbox as C } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** A square tick box: 4 px radius like a chip, blue when on (DESIGN.md sections 6 and 9). */
export function Checkbox({ className, ...props }: ComponentProps<typeof C.Root>) {
  return (
    <C.Root
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-chip border border-rule-strong bg-panel-2 transition-colors duration-120",
        "hover:border-text-2 data-[state=checked]:border-blue data-[state=checked]:bg-blue",
        "disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <C.Indicator className="text-on-blue">
        <Check aria-hidden strokeWidth={2.5} className="size-3" />
      </C.Indicator>
    </C.Root>
  );
}
