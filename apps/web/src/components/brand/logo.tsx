import { cn } from "@/lib/cn";
import { WORDMARK_KEY, WORDMARK_PATH, WORDMARK_VIEWBOX } from "./wordmark-path";

/*
 * The Animatrix logo (DESIGN.md section 1). Geometry matches the masters in brand/svg, which
 * brand/build.py generates; change it there, never here alone. Flat by rule: no glow, gradient
 * or shadow.
 */

/** The Ease mark: an ease-in-out curve from a blue start (the rough) to a red key. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-6 shrink-0", className)}>
      <path
        d="M3.9 23.6C13.9 23.6 16.9 9.6 26.9 9.6"
        fill="none"
        stroke="var(--text)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="3.9" cy="23.6" r="2.4" fill="var(--blue)" />
      <rect
        x="24.3"
        y="7"
        width="5.2"
        height="5.2"
        transform="rotate(45 26.9 9.6)"
        fill="var(--red)"
      />
    </svg>
  );
}

/**
 * The lowercase wordmark, drawn from outlines (not live text), so it looks identical everywhere.
 * Size it by height; the width follows.
 */
export function Wordmark({ className }: { className?: string }) {
  const { cx, cy, side } = WORDMARK_KEY;
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      role="img"
      aria-label="Animatrix"
      className={cn("h-[15px] w-auto shrink-0 text-text", className)}
    >
      <path d={WORDMARK_PATH} fill="currentColor" />
      <rect
        x={cx - side / 2}
        y={cy - side / 2}
        width={side}
        height={side}
        transform={`rotate(45 ${cx} ${cy})`}
        fill="var(--red)"
      />
    </svg>
  );
}

/**
 * Mark and wordmark together, as in the master lockup: the mark is 1.6× the wordmark's height,
 * and it centres on the wordmark's x-height (which sits 14.8% of the wordmark's height below the
 * centre of its ink box, hence the nudge).
 */
export function Lockup({
  showWordmark = true,
  wordmarkClassName,
  className,
}: {
  showWordmark?: boolean;
  wordmarkClassName?: string;
  className?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <LogoMark className="size-7" />
      {showWordmark && (
        <Wordmark className={cn("h-[17.5px] -translate-y-[14.8%]", wordmarkClassName)} />
      )}
    </span>
  );
}
