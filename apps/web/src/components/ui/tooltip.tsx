import { Tooltip as T } from "radix-ui";
import type { ReactNode } from "react";

export const TooltipProvider = T.Provider;

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  disabled?: boolean;
}

export function Tooltip({ content, children, side = "top", disabled = false }: TooltipProps) {
  if (disabled) return <>{children}</>;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={8}
          className="z-50 rounded-control border border-rule-strong bg-panel px-2 py-1 type-meta text-text shadow-float data-[state=delayed-open]:animate-[fade-in_var(--dur-fast)_var(--ease-out)]"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
