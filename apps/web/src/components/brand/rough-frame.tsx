import { cn } from "@/lib/cn";

/** A blue-pencil rough of an empty frame: the visual for "nothing here yet". */
export function RoughFrame({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 90"
      aria-hidden
      className={cn("h-auto w-40", className)}
      fill="none"
      strokeLinecap="round"
    >
      <rect x="6" y="6" width="148" height="78" rx="2" stroke="var(--blue)" strokeWidth="1.2" />
      <path d="M8 9.5h144M9 82h141" stroke="var(--blue)" strokeWidth=".7" opacity=".45" />
      <path
        d="M30 64c14-2 24-24 44-28s32 6 50-8"
        stroke="var(--blue)"
        strokeWidth="1.3"
        strokeDasharray="3 4"
      />
      <rect
        x="119.5"
        y="22"
        width="7"
        height="7"
        transform="rotate(45 123 25.5)"
        fill="var(--red)"
      />
      <path d="M22 70l6-6M22 64l6 6" stroke="var(--blue)" strokeWidth="1" opacity=".7" />
    </svg>
  );
}
