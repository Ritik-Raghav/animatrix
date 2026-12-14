import { STEPS, type StepKind } from "@animatrix/shared";
import { cn } from "@/lib/cn";

export type StripTone = "progress" | "waiting" | "done";

const CURRENT: Record<StripTone, string> = {
  progress: "bg-blue",
  waiting: "bg-amber",
  done: "bg-green",
};

/** Thirteen ticks, one per pipeline step: done, current, still to come (DESIGN.md section 8). */
export function ProgressStrip({
  step,
  tone,
  className,
}: {
  step: StepKind;
  tone: StripTone;
  className?: string;
}) {
  const index = STEPS.findIndex((s) => s.kind === step);
  const current = STEPS[index];
  const label = current ? `Step ${index + 1} of ${STEPS.length}: ${current.label}` : "Not started";
  return (
    <div role="img" aria-label={label} title={label} className={cn("flex gap-0.5", className)}>
      {STEPS.map((s, i) => (
        <span
          key={s.kind}
          className={cn(
            "h-1 flex-1",
            i < index ? "bg-text-2" : i === index ? CURRENT[tone] : "bg-rule-strong",
          )}
        />
      ))}
    </div>
  );
}
