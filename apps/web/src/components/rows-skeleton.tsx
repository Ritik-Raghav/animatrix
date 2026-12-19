import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

/** Title widths that vary like real titles do, the same on every render. */
const TITLE = ["w-2/5", "w-3/5", "w-1/2", "w-2/3", "w-1/3", "w-[45%]"];
const DETAIL = ["w-1/4", "w-1/3", "w-1/5", "w-2/5"];

/**
 * Placeholder rows shaped like the list they stand in for: hairlines between rows, a title and
 * a shorter detail line, and optionally a play button or thumbnail at the start and a value at
 * the end. Fades in only if loading takes a while (see `.skeleton`).
 */
export function RowsSkeleton({
  rows = 5,
  label,
  lead,
  trail = true,
  detail = true,
  className,
}: {
  rows?: number;
  /** What's loading, for screen readers: "Loading the library". */
  label: string;
  lead?: "button" | "frame";
  trail?: boolean;
  detail?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className={cn("divide-y divide-rule border-y border-rule", className)}
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-1 py-3 sm:gap-4">
          {lead === "button" && <Skeleton className="size-8 shrink-0 rounded-control" />}
          {lead === "frame" && <Skeleton className="aspect-video w-[88px] shrink-0 sm:w-28" />}
          <div className="grid min-w-0 flex-1 gap-2">
            <Skeleton className={cn("h-3.5", TITLE[i % TITLE.length])} />
            {detail && <Skeleton className={cn("h-3", DETAIL[i % DETAIL.length])} />}
          </div>
          {trail && <Skeleton className="h-3.5 w-14 shrink-0 sm:w-20" />}
        </div>
      ))}
    </div>
  );
}
