import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * One line that asks for the creator's action, with the action beside it. Amber means waiting
 * for you, red means something is broken (DESIGN.md section 3). Shown only when it applies.
 */
export function Notice({
  tone = "waiting",
  children,
  action,
  className,
}: {
  tone?: "waiting" | "error";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 border border-rule bg-panel py-2.5 pl-3 pr-2 text-14 sm:pl-4",
        tone === "error" ? "border-l-red" : "border-l-amber",
        "border-l-2",
        className,
      )}
    >
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
