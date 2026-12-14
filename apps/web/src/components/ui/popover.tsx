import { Popover as P } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;

export function PopoverContent({
  className,
  align = "start",
  ...props
}: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={8}
        className={cn(
          "z-50 w-80 rounded-float border border-rule-strong bg-panel text-text shadow-float outline-none",
          "data-[state=open]:animate-[rise-in_var(--dur-base)_var(--ease-out)]",
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
