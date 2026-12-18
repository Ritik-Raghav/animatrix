import { describe, expect, it } from "vitest";
import { STEP_KINDS, STEP_STATES, type StepKind, type StepState } from "./pipeline";
import {
  currentStep,
  initialStates,
  isPlanError,
  next,
  plan,
  type StepAction,
  type StepSnapshot,
} from "./step-machine";

const ACTIONS: StepAction[] = [
  "run",
  "start",
  "finish",
  "fail",
  "approve",
  "requestChanges",
  "cancel",
  "edit",
  "reopen",
  "unlock",
];

/** Every allowed move of a plain (not lockable) step with a draft; anything else is null. */
const ALLOWED: Partial<Record<StepState, Partial<Record<StepAction, StepState>>>> = {
  ready: { run: "queued" },
  queued: { start: "running", fail: "failed", cancel: "awaiting_review" },
  running: { finish: "awaiting_review", fail: "failed", cancel: "awaiting_review" },
  awaiting_review: {
    run: "queued",
    approve: "approved",
    requestChanges: "queued",
    edit: "awaiting_review",
  },
  approved: { run: "queued", edit: "awaiting_review", reopen: "awaiting_review" },
  locked: { unlock: "approved" },
  stale: { run: "queued", edit: "awaiting_review" },
  failed: { run: "queued", edit: "awaiting_review" },
};

describe("F06-T01: every transition of a step", () => {
  for (const state of STEP_STATES) {
    for (const action of ACTIONS) {
      const expected = ALLOWED[state]?.[action] ?? null;
      it(`${state} + ${action} → ${expected ?? "not allowed"}`, () => {
        expect(next({ kind: "research", state, hasDraft: true }, action)).toBe(expected);
      });
    }
  }

  it("locks a lockable step on approval", () => {
    expect(next({ kind: "script", state: "awaiting_review", hasDraft: true }, "approve")).toBe(
      "locked",
    );
  });

  it("cancels back to ready when there's no earlier draft", () => {
    expect(next({ kind: "pitches", state: "running", hasDraft: false }, "cancel")).toBe("ready");
  });
});

function pipeline(states: Partial<Record<StepKind, StepState>>, drafts: StepKind[] = []) {
  const base = initialStates();
  return STEP_KINDS.map((kind): StepSnapshot => ({
    kind,
    state: states[kind] ?? (base[kind] === "ready" && states.pitches ? "blocked" : base[kind]),
    hasDraft: drafts.includes(kind),
  }));
}

describe("what an action does to the rest of the pipeline", () => {
  it("opens the next step when one is approved", () => {
    const result = plan(
      pipeline({ pitches: "awaiting_review" }, ["pitches"]),
      "pitches",
      "approve",
    );
    expect(result).toEqual({
      changes: [
        { kind: "pitches", from: "awaiting_review", to: "approved" },
        { kind: "research", from: "blocked", to: "ready" },
      ],
    });
  });

  it("won't run a step until the one before it is approved", () => {
    const result = plan(
      pipeline({ pitches: "awaiting_review", research: "ready" }, ["pitches"]),
      "research",
      "run",
    );
    expect(isPlanError(result) && result.code).toBe("blocked");
  });

  it("keeps later drafts as stale when an approved input changes, and re-blocks the rest", () => {
    const steps = pipeline(
      { pitches: "approved", research: "approved", hooks: "awaiting_review", beats: "ready" },
      ["pitches", "research", "hooks"],
    );
    const result = plan(steps, "pitches", "reopen");
    expect(result).toEqual({
      changes: [
        { kind: "pitches", from: "approved", to: "awaiting_review" },
        { kind: "research", from: "approved", to: "stale" },
        { kind: "hooks", from: "awaiting_review", to: "stale" },
        { kind: "beats", from: "ready", to: "blocked" },
      ],
    });
  });

  it("refuses to change an input while a later step is running on it", () => {
    const steps = pipeline({ pitches: "approved", research: "running" }, ["pitches"]);
    const result = plan(steps, "pitches", "edit");
    expect(isPlanError(result) && result.message).toMatch(/Research is running/);
  });

  it("marks later work stale when a locked script is unlocked (F07-T02)", () => {
    const steps = pipeline(
      {
        pitches: "approved",
        research: "approved",
        hooks: "approved",
        beats: "approved",
        script: "locked",
        voice: "awaiting_review",
      },
      ["pitches", "research", "hooks", "beats", "script", "voice"],
    );
    const result = plan(steps, "script", "unlock");
    expect(result).toMatchObject({
      changes: [
        { kind: "script", from: "locked", to: "approved" },
        { kind: "voice", from: "awaiting_review", to: "stale" },
      ],
    });
  });

  it("explains a refused action in words", () => {
    const result = plan(pipeline({ pitches: "running" }), "pitches", "run");
    expect(result).toEqual({ code: "not_allowed", message: "Pitches is already running." });
  });
});

describe("where a project stands", () => {
  it("starts with pitches ready and everything else waiting", () => {
    const states = initialStates();
    expect(states.pitches).toBe("ready");
    expect(Object.values(states).filter((s) => s === "blocked")).toHaveLength(11);
  });

  it("is on the first step that isn't approved", () => {
    expect(currentStep(pipeline({ pitches: "approved", research: "ready" }))).toBe("research");
  });
});
