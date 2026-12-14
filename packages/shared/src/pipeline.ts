/**
 * The video pipeline: its steps, the states a step moves through, and the job queues.
 * These constants are the single source of truth; the Prisma enums mirror them and a test
 * in `@animatrix/db` checks that the two never drift apart.
 */

export const STEP_KINDS = [
  "pitches",
  "research",
  "hooks",
  "beats",
  "script",
  "voice",
  "timeline",
  "styleframes",
  "scenes",
  "sound",
  "render",
  "publish",
  "retention",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export type CheckpointKind = "pick" | "approve" | "approve_and_lock" | "none";

export interface StepDefinition {
  kind: StepKind;
  /** Number shown in the UI, matching the playbook (0, 1, 2a, …). */
  number: string;
  label: string;
  summary: string;
  checkpoint: CheckpointKind;
}

export const STEPS: readonly StepDefinition[] = [
  {
    kind: "pitches",
    number: "0",
    label: "Pitches",
    summary: "Ideas with a hook, a journey and a reveal",
    checkpoint: "pick",
  },
  {
    kind: "research",
    number: "1",
    label: "Research",
    summary: "Sourced facts and an outline in acts",
    checkpoint: "approve",
  },
  {
    kind: "hooks",
    number: "2a",
    label: "Hook lab",
    summary: "Five cold opens that win the first 5 seconds",
    checkpoint: "pick",
  },
  {
    kind: "beats",
    number: "2b",
    label: "Beat sheet",
    summary: "Story and pictures designed together",
    checkpoint: "approve",
  },
  {
    kind: "script",
    number: "2c",
    label: "Script",
    summary: "Tight, linted narration written to be heard",
    checkpoint: "approve_and_lock",
  },
  {
    kind: "voice",
    number: "3",
    label: "Voice",
    summary: "Narration with automatic voice QC",
    checkpoint: "approve_and_lock",
  },
  {
    kind: "timeline",
    number: "4",
    label: "Timing",
    summary: "Every word aligned to the frame",
    checkpoint: "none",
  },
  {
    kind: "styleframes",
    number: "5",
    label: "Style frames",
    summary: "Look, model sheet and animatic",
    checkpoint: "approve",
  },
  {
    kind: "scenes",
    number: "6",
    label: "Animation",
    summary: "Scenes cued to the narration",
    checkpoint: "approve",
  },
  {
    kind: "sound",
    number: "7",
    label: "Sound",
    summary: "Licensed music, effects and the master mix",
    checkpoint: "approve",
  },
  {
    kind: "render",
    number: "8",
    label: "Render and QC",
    summary: "4K master with automated checks",
    checkpoint: "approve",
  },
  {
    kind: "publish",
    number: "9",
    label: "Publishing kit",
    summary: "Titles, chapters, captions, thumbnails",
    checkpoint: "pick",
  },
  {
    kind: "retention",
    number: "10",
    label: "Retention review",
    summary: "Learn from real viewers",
    checkpoint: "none",
  },
];

export const STEP_STATES = [
  "blocked",
  "ready",
  "queued",
  "running",
  "awaiting_review",
  "approved",
  "locked",
  "stale",
  "failed",
] as const;
export type StepState = (typeof STEP_STATES)[number];

export const QUEUE_NAMES = ["system", "llm", "tts", "align", "render", "media"] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

/** Queues whose jobs need the (single, 6 GB) GPU and therefore share one lock. */
export const GPU_QUEUES: readonly QueueName[] = ["tts", "render"];

/** Redis key prefix for every BullMQ queue, so Animatrix never collides with other apps. */
export const QUEUE_PREFIX = "animatrix:bull";
