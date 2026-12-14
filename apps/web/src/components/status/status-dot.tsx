import type { ComponentStatus } from "@animatrix/shared";
import { cn } from "@/lib/cn";

const COLOURS: Record<ComponentStatus | "unknown", string> = {
  up: "bg-green",
  degraded: "bg-amber",
  down: "bg-red",
  unknown: "bg-text-3",
};

export function StatusDot({
  status,
  className,
}: {
  status: ComponentStatus | "unknown";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-mark", COLOURS[status], className)}
    />
  );
}
