import { STEP_KINDS, STEPS, type StepKind, type StepState } from "./pipeline";

/**
 * The step state machine (ARCHITECTURE.md section 6.2), as pure functions so the API, the
 * worker and the web app agree, and every transition is unit-tested (F06-T01).
 *
 * A step's own move comes from `next`. `plan` adds what the move means for the rest of the
 * pipeline: the next step opens when this one is approved, and later steps go stale (keeping
 * their drafts) or back to blocked when an approved input changes.
 */

/** Steps that can run in this build. Later steps arrive with their milestones. */
export const RUNNABLE_STEPS: readonly StepKind[] = [
  "pitches",
  "research",
  "hooks",
  "beats",
  "script",
  "voice",
  "styleframes",
  "scenes",
  "sound",
  "render",
  "publish",
];

export type StepAction =
  /** Start, regenerate or re-run. */
  | "run"
  /** A worker took the job. */
  | "start"
  /** The worker produced a draft. */
  | "finish"
  | "fail"
  | "approve"
  /** Send it back with a note: runs again. */
  | "requestChanges"
  | "cancel"
  /** A new version written by hand, or an old one restored. */
  | "edit"
  /** Take back an approval (undo). */
  | "reopen"
  | "unlock";

export interface StepSnapshot {
  kind: StepKind;
  state: StepState;
  /** Whether the step has a draft (a current artefact version). */
  hasDraft: boolean;
}

export const isLockable = (kind: StepKind) =>
  STEPS.find((s) => s.kind === kind)?.checkpoint === "approve_and_lock";

const DONE: readonly StepState[] = ["approved", "locked"];
const BUSY: readonly StepState[] = ["queued", "running"];

/** The step's own next state, or null when the action isn't allowed from where it is. */
export function next(step: StepSnapshot, action: StepAction): StepState | null {
  const { state } = step;
  if (step.kind === "timeline") {
    return action === "edit" && ["ready", "approved", "stale"].includes(state) ? "approved" : null;
  }
  switch (action) {
    case "run":
      return ["ready", "failed", "awaiting_review", "stale", "approved"].includes(state)
        ? "queued"
        : null;
    case "start":
      return state === "queued" ? "running" : null;
    case "finish":
      return state === "running" ? "awaiting_review" : null;
    case "fail":
      return BUSY.includes(state) ? "failed" : null;
    case "approve":
      return state === "awaiting_review" ? (isLockable(step.kind) ? "locked" : "approved") : null;
    case "requestChanges":
      return state === "awaiting_review" ? "queued" : null;
    case "cancel":
      return BUSY.includes(state) ? (step.hasDraft ? "awaiting_review" : "ready") : null;
    case "edit":
      return ["awaiting_review", "approved", "stale", "failed"].includes(state)
        ? "awaiting_review"
        : null;
    case "reopen":
      return state === "approved" ? "awaiting_review" : null;
    case "unlock":
      return state === "locked" ? "approved" : null;
  }
}

export type PlanError =
  | { code: "not_allowed"; message: string }
  | { code: "blocked"; message: string }
  | { code: "busy"; message: string };

export interface Plan {
  /** Every step whose state changes, this one first. */
  changes: { kind: StepKind; from: StepState; to: StepState }[];
}

const label = (kind: StepKind) => STEPS.find((s) => s.kind === kind)?.label ?? kind;

const NOT_ALLOWED: Record<StepAction, (kind: StepKind, state: StepState) => string> = {
  run: (k, s) =>
    s === "locked"
      ? `${label(k)} is locked. Unlock it first.`
      : s === "blocked"
        ? `${label(k)} can't start until the step before it is approved.`
        : `${label(k)} is already ${s === "running" ? "running" : "queued"}.`,
  start: (k) => `${label(k)} isn't queued.`,
  finish: (k) => `${label(k)} isn't running.`,
  fail: (k) => `${label(k)} isn't running.`,
  approve: (k) => `${label(k)} has no draft waiting for review.`,
  requestChanges: (k) => `${label(k)} has no draft waiting for review.`,
  cancel: (k) => `${label(k)} isn't running.`,
  edit: (k, s) =>
    s === "locked" ? `${label(k)} is locked. Unlock it first.` : `${label(k)} can't be edited now.`,
  reopen: (k) => `${label(k)} isn't approved.`,
  unlock: (k) => `${label(k)} isn't locked.`,
};

/**
 * What an action does to the whole pipeline. Pure: the caller applies the changes inside one
 * transaction with a version check (F07-T07).
 */
export function plan(
  steps: readonly StepSnapshot[],
  kind: StepKind,
  action: StepAction,
): Plan | PlanError {
  const ordered = [...steps].sort(
    (a, b) => STEP_KINDS.indexOf(a.kind) - STEP_KINDS.indexOf(b.kind),
  );
  const index = ordered.findIndex((s) => s.kind === kind);
  const step = ordered[index];
  if (!step) return { code: "not_allowed", message: `No ${kind} step.` };
  const to = next(step, action);
  if (!to) return { code: "not_allowed", message: NOT_ALLOWED[action](kind, step.state) };

  const upstream = ordered[index - 1];
  if (kind === "timeline" && upstream?.state !== "locked")
    return { code: "blocked", message: "Lock Voice before editing timing." };
  if (action === "run" && upstream && !DONE.includes(upstream.state))
    return {
      code: "blocked",
      message: `${label(kind)} can't start until ${label(upstream.kind)} is approved.`,
    };

  const changes: Plan["changes"] = [{ kind, from: step.state, to }];
  const later = ordered.slice(index + 1);

  // An approved input is about to change: later work goes stale, or back to waiting.
  const invalidates =
    (kind === "timeline" && action === "edit") ||
    (DONE.includes(step.state) && !DONE.includes(to)) ||
    action === "unlock";
  if (invalidates) {
    const busy = later.find((s) => BUSY.includes(s.state));
    if (busy)
      return {
        code: "busy",
        message: `${label(busy.kind)} is running on this input. Wait for it or cancel it first.`,
      };
    for (const s of later) {
      const target: StepState = s.hasDraft
        ? "stale"
        : kind === "timeline" && s === later[0]
          ? "ready"
          : "blocked";
      if (s.state !== target) changes.push({ kind: s.kind, from: s.state, to: target });
    }
  }

  // Approval opens the next step.
  const following = later[0];
  if (kind === "voice" && to === "locked" && following?.kind === "timeline") {
    changes.push({ kind: "timeline", from: following.state, to: "approved" });
    const style = later[1];
    if (style?.state === "blocked")
      changes.push({ kind: style.kind, from: "blocked", to: "ready" });
  } else if (
    DONE.includes(to) &&
    following?.state === "blocked" &&
    !changes.some((c) => c.kind === following.kind)
  )
    changes.push({ kind: following.kind, from: "blocked", to: "ready" });

  return { changes };
}

export const isPlanError = (p: Plan | PlanError): p is PlanError => "code" in p;

/** The step a project is on: the first one that isn't approved or locked. */
export function currentStep(steps: readonly Pick<StepSnapshot, "kind" | "state">[]): StepKind {
  const ordered = [...steps].sort(
    (a, b) => STEP_KINDS.indexOf(a.kind) - STEP_KINDS.indexOf(b.kind),
  );
  return ordered.find((s) => !DONE.includes(s.state))?.kind ?? "publish";
}

/** The states every step starts in: the first is ready, the rest wait for it. */
export function initialStates(): Record<StepKind, StepState> {
  return Object.fromEntries(STEP_KINDS.map((k, i) => [k, i === 0 ? "ready" : "blocked"])) as Record<
    StepKind,
    StepState
  >;
}
