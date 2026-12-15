import { Dialog as D } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;
export const DialogTitle = D.Title;
export const DialogDescription = D.Description;

function Overlay() {
  return (
    <D.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-[fade-in_var(--dur-base)_var(--ease-out)]" />
  );
}

export function DialogContent({ className, children, ...props }: ComponentProps<typeof D.Content>) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-[fade-in_var(--dur-base)_var(--ease-out)] data-[state=closed]:animate-[fade-out_var(--dur-fast)_var(--ease-out)_forwards]" />
      <D.Content
        className={cn(
          "fixed inset-x-0 top-[14vh] mx-auto z-50 w-[calc(100vw-2rem)] max-w-xl overflow-hidden rounded-float border border-rule-strong bg-panel text-text shadow-float",
          "data-[state=open]:animate-[dialog-in_var(--dur-base)_var(--ease-out)] data-[state=closed]:animate-[dialog-out_var(--dur-fast)_var(--ease-out)_forwards]",
          className,
        )}
        {...props}
      >
        {children}
      </D.Content>
    </D.Portal>
  );
}

/** The navigation drawer on small screens: slides in from the left edge. */
export function SheetContent({ className, children, ...props }: ComponentProps<typeof D.Content>) {
  return (
    <D.Portal>
      <Overlay />
      <D.Content
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-rule bg-bg",
          "data-[state=open]:animate-[sheet-in_var(--dur-slow)_var(--ease-out)]",
          className,
        )}
        {...props}
      >
        {children}
      </D.Content>
    </D.Portal>
  );
}
