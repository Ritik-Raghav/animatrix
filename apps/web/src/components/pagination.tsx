import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { pageWindow } from "@/lib/use-page";

/**
 * Moves through a long list a page at a time: "26–50 of 228" with previous, next and page
 * numbers (just previous and next on phones). Hidden when everything fits on one page.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  label,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  /** What's being paged, for screen readers: "Projects pages". */
  label: string;
  className?: string;
}) {
  const count = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const current = Math.min(Math.max(1, page), count);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  return (
    <nav
      aria-label={label}
      className={cn("mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2", className)}
    >
      <p className="text-13 tabular-nums text-text-2" aria-live="polite">
        {from.toLocaleString("en-GB")}–{to.toLocaleString("en-GB")} of{" "}
        {total.toLocaleString("en-GB")}
      </p>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          icon={<ChevronLeft aria-hidden />}
          disabled={current <= 1}
          onClick={() => onPage(current - 1)}
          className="pointer-coarse:h-11"
        >
          Previous
        </Button>
        <ol className="hidden items-center gap-1 sm:flex">
          {pageWindow(current, count).map((p, i) =>
            p === "gap" ? (
              <li key={`gap${i}`} aria-hidden className="w-6 text-center text-13 text-text-3">
                …
              </li>
            ) : (
              <li key={p}>
                <Button
                  size="sm"
                  variant={p === current ? "secondary" : "ghost"}
                  aria-label={`Page ${p}`}
                  aria-current={p === current ? "page" : undefined}
                  onClick={() => onPage(p)}
                  className="min-w-8 px-2 tabular-nums"
                >
                  {p}
                </Button>
              </li>
            ),
          )}
        </ol>
        <span className="px-1 text-13 tabular-nums text-text-2 sm:hidden">
          Page {current} of {count}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={current >= count}
          onClick={() => onPage(current + 1)}
          className="pointer-coarse:h-11"
        >
          Next
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
