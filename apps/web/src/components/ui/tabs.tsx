import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Underline tabs that sit on a hairline. The selected tab gets a 2 px blue edge (DESIGN.md
 * section 9, "Selected"). Each tab can carry one line of live state under its label.
 */
export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    // The hairline sits on a wrapper, so the strip itself can scroll sideways on phones.
    <div className="border-b border-rule">
      <TabsPrimitive.List
        className={cn("flex gap-1 overflow-x-auto [scrollbar-width:none] sm:gap-6", className)}
        {...props}
      />
    </div>
  );
}

export function TabsTrigger({
  className,
  children,
  meta,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger> & { meta?: ReactNode }) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "group relative grid shrink-0 justify-items-start gap-0.5 whitespace-nowrap rounded-t-control px-2 pb-3 pt-2 text-left sm:px-0",
        "text-text-2 transition-colors duration-120 hover:text-text data-[state=active]:text-text",
        "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-blue after:transition-transform after:duration-(--dur-base) after:ease-out data-[state=active]:after:scale-x-100 motion-reduce:after:transition-none",
        className,
      )}
      {...props}
    >
      <span className="text-14 font-medium">{children}</span>
      {meta && (
        <span className="flex items-center gap-1.5 type-meta tabular-nums text-text-2">{meta}</span>
      )}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-8", className)} {...props} />;
}
