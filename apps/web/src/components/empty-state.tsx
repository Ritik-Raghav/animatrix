import type { ReactNode } from "react";
import { RoughFrame } from "@/components/brand/rough-frame";
import { cn } from "@/lib/cn";

/** What will appear here, and the one action that makes it appear (DESIGN.md section 8). */
export function EmptyState({
  title,
  description,
  note,
  children,
  className,
}: {
  title: string;
  description: ReactNode;
  /** A plain sentence about when this arrives, if it isn't built yet. */
  note?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid items-center gap-6 border border-dashed border-rule-strong px-6 py-10 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-10 sm:px-10",
        className,
      )}
    >
      <RoughFrame className="w-36 sm:w-44" />
      <div className="max-w-[52ch]">
        <h2 className="type-heading">{title}</h2>
        <p className="mt-2 text-14 text-text-2">{description}</p>
        {note && <p className="mt-3 type-meta text-text-2">{note}</p>}
        {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
      </div>
    </section>
  );
}
