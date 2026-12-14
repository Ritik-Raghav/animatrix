import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A video frame on the graphite stage: 16:9, 4 px corners, hairline edge. Use it for every
 * thumbnail and preview so the frame is always judged against the same neutral surround.
 */
export function Frame({
  children,
  runtime,
  className,
}: {
  children: ReactNode;
  /** Shown bottom right, like a player, when known. */
  runtime?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-chip bg-stage ring-1 ring-inset ring-frame-edge",
        className,
      )}
    >
      {children}
      {runtime && (
        <span className="absolute bottom-1.5 right-1.5 rounded-chip bg-frame-badge px-1 type-micro tabular-nums text-frame-badge-text">
          {runtime}
        </span>
      )}
    </div>
  );
}
