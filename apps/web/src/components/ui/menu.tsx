import { Check } from "lucide-react";
import { DropdownMenu as M } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** A menu of actions or one exclusive choice, opened from a button. Floats like a popover. */
export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export const MenuRadioGroup = M.RadioGroup;

export function MenuContent({
  className,
  align = "start",
  ...props
}: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={8}
        collisionPadding={16}
        className={cn(
          "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto rounded-float border border-rule-strong bg-panel p-1 text-text shadow-float outline-none",
          "data-[state=open]:animate-[rise-in_var(--dur-base)_var(--ease-out)]",
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof M.Label>) {
  return <M.Label className={cn("px-2 pb-1 pt-2 type-meta text-text-2", className)} {...props} />;
}

export function MenuSeparator({ className, ...props }: ComponentProps<typeof M.Separator>) {
  return <M.Separator className={cn("-mx-1 my-1 h-px bg-rule", className)} {...props} />;
}

const item =
  "relative flex min-h-9 cursor-default select-none items-center gap-3 rounded-control px-2 py-1.5 text-13 text-text outline-none data-highlighted:bg-panel-2 data-disabled:opacity-45 pointer-coarse:min-h-11";

export function MenuItem({ className, ...props }: ComponentProps<typeof M.Item>) {
  return <M.Item className={cn(item, className)} {...props} />;
}

/** One option in a `MenuRadioGroup`; the chosen one carries a check at the end. */
export function MenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof M.RadioItem>) {
  return (
    <M.RadioItem className={cn(item, "pr-8", className)} {...props}>
      {children}
      <M.ItemIndicator className="absolute right-2 flex text-blue">
        <Check className="size-4" aria-hidden />
      </M.ItemIndicator>
    </M.RadioItem>
  );
}
