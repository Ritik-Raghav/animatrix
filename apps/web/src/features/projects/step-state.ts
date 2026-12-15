import type { StepState, StepView } from "@animatrix/shared";

/** A step's state in the creator's words. */
export const STATE_LABEL: Record<StepState, string> = {
  blocked: "Waiting for the step before",
  ready: "Ready to start",
  queued: "Queued",
  running: "Writing",
  awaiting_review: "Waiting for you",
  approved: "Approved",
  locked: "Locked",
  stale: "Out of date",
  failed: "Didn't finish",
};

/**
 * Chip tones by meaning (DESIGN.md section 8): blue is a rough draft or work in progress,
 * amber waits for the creator, green is done, red is broken.
 */
export function stateTone(step: Pick<StepView, "state" | "runnable">) {
  switch (step.state) {
    case "approved":
    case "locked":
      return "done" as const;
    case "awaiting_review":
    case "stale":
      return "waiting" as const;
    case "queued":
    case "running":
      return "rough" as const;
    case "failed":
      return "key" as const;
    default:
      return "neutral" as const;
  }
}
