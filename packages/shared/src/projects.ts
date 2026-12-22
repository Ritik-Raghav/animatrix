import { publishingSchema } from "./publish";
import { animationSchema } from "./animation";
import { renderSchema, renderPresetSchema } from "./render";
import { soundSchema } from "./sound";
import { styleFramesSchema } from "./styleframes";
import { narrationRequestSchema } from "./narration";
import { scriptContentSchema, reasonsSchema } from "./script";
import { hooksContentSchema, beatsContentSchema } from "./story";
import { researchInputSchema, researchContentSchema } from "./research";
import { directionFields, directionSchema } from "./direction";
import { z } from "zod";
import { JOB_STATES, jobErrorSchema } from "./ai";
import { pitchSchema } from "./artefacts";
import { notificationViewSchema } from "./notifications";
import { QUEUE_NAMES, STEP_KINDS, STEP_STATES } from "./pipeline";

/*
 * Projects, steps, artefact versions and the topic queue (F06, F07, F08, M3a). One project is
 * one video; its 12 steps move through the state machine in `step-machine.ts`.
 */

export const VIDEO_FORMATS = ["explainer", "short"] as const;

/** What the creator asked for: the topic, an optional first line, the format and the direction. */
export const projectBriefSchema = z.object({
  topic: z.string().trim().min(3, "Describe the topic first.").max(500),
  hook: z.string().trim().max(300).default(""),
  format: z.enum(VIDEO_FORMATS).default("explainer"),
  ...directionFields,
});
export type ProjectBrief = z.infer<typeof projectBriefSchema>;

/** Step 0's artefact: the pitches written for the brief. */
export const pitchesContentSchema = z.object({ pitches: z.array(pitchSchema).min(1).max(10) });
export type PitchesContent = z.infer<typeof pitchesContentSchema>;

/** Content schemas by step, for the steps built so far. Every write is checked against these. */
export const STEP_CONTENT = {
  pitches: pitchesContentSchema,
  research: researchContentSchema,
  hooks: hooksContentSchema,
  beats: beatsContentSchema,
  script: scriptContentSchema,
  styleframes: styleFramesSchema,
  scenes: animationSchema,
  sound: soundSchema,
  render: renderSchema,
  publish: publishingSchema,
} as const;

export const versionViewSchema = z.object({
  id: z.uuid(),
  n: z.number().int(),
  content: z.unknown(),
  createdBy: z.enum(["user", "ai"]),
  modelUsed: z.string().nullable(),
  promptVersion: z.string().nullable(),
  note: z.string().nullable(),
  /** For pick-one steps: which option was picked when it was approved. */
  choice: z.number().int().nullable(),
  approvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type VersionView = z.infer<typeof versionViewSchema>;

export const stepJobSchema = z.object({
  id: z.string(),
  state: z.enum(JOB_STATES),
  progress: z.number().int(),
  /** What it's doing now, for the progress bar. */
  phase: z.string().nullable().default(null),
  error: jobErrorSchema.nullable(),
  createdAt: z.iso.datetime(),
});

export const stepViewSchema = z.object({
  id: z.uuid(),
  kind: z.enum(STEP_KINDS),
  state: z.enum(STEP_STATES),
  /** Sent back with every action, so two changes can't both win (F07-T07). */
  version: z.number().int(),
  lockedAt: z.iso.datetime().nullable(),
  staleReason: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** False for steps whose milestone hasn't shipped yet. */
  runnable: z.boolean(),
  artefactId: z.uuid().nullable(),
  current: versionViewSchema.nullable(),
  versionCount: z.number().int(),
  /** The latest job for this step, while it runs or when it failed. */
  job: stepJobSchema.nullable(),
});
export type StepView = z.infer<typeof stepViewSchema>;

export const projectViewSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  mode: z.enum(["guided", "autopilot"]),
  status: z.enum(["active", "archived"]),
  brief: projectBriefSchema,
  currentStep: z.enum(STEP_KINDS),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  steps: z.array(stepViewSchema),
});
export type ProjectView = z.infer<typeof projectViewSchema>;

export const createProjectBodySchema = projectBriefSchema.extend({
  /** Start from this Topic queue item; it leaves the queue. */
  topicItemId: z.uuid().optional(),
  /** Start from a pitch already chosen (from Home's draft): step 0 is approved with it. */
  pitch: pitchSchema.optional(),
});
export type CreateProjectBody = z.input<typeof createProjectBodySchema>;

export const updateProjectBodySchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    mode: z.enum(["guided", "autopilot"]),
    status: z.enum(["active", "archived"]),
    /** Change the genre or tone; the steps still to run follow it. */
    direction: z.object({
      genre: directionSchema.shape.genre.unwrap().optional(),
      tone: directionSchema.shape.tone.unwrap().optional(),
    }),
  })
  .partial();

const versioned = z.object({ version: z.number().int().min(0) });
export const runStepBodySchema = versioned.extend({
  preset: renderPresetSchema.optional(),
  narration: narrationRequestSchema.optional(),
  note: z.string().trim().max(1000).optional(),
  research: researchInputSchema.optional(),
  /** Pitches only: how many to write. */
  count: z.number().int().min(3).max(10).optional(),
});
export type RunStepBody = z.infer<typeof runStepBodySchema>;
export const approveStepBodySchema = versioned.extend({
  reasons: reasonsSchema.optional(),
  choice: z.number().int().min(0).optional(),
});
export const requestChangesBodySchema = versioned.extend({
  research: researchInputSchema.optional(),
  note: z.string().trim().min(1, "Say what should change.").max(1000),
});
export const stepActionBodySchema = versioned;

export const saveVersionBodySchema = z.object({
  /** The step's version the edit was based on. */
  version: z.number().int().min(0),
  content: z.unknown(),
  note: z.string().trim().max(500).optional(),
});

export const runStepResultSchema = z.object({ jobId: z.string(), project: projectViewSchema });

// ─── Topic queue ────────────────────────────────────────────────────────────

export const topicItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  hook: z.string(),
  createdAt: z.iso.datetime(),
});
export type TopicItem = z.infer<typeof topicItemSchema>;

export const saveTopicBodySchema = z.object({
  title: z.string().trim().min(1, "Enter a topic title.").max(200),
  hook: z.string().trim().max(300).default(""),
});
export const orderTopicsBodySchema = z.object({ ids: z.array(z.uuid()).max(500) });

// ─── Home overview ──────────────────────────────────────────────────────────

export const activityViewSchema = z.object({
  /** The approved version. */
  id: z.uuid(),
  at: z.iso.datetime(),
  projectId: z.uuid(),
  projectTitle: z.string(),
  stepId: z.uuid(),
  step: z.enum(STEP_KINDS),
  kind: z.enum(["approved", "locked"]),
  text: z.string(),
});
export type ActivityView = z.infer<typeof activityViewSchema>;

export const studioSchema = z.object({
  projects: z.array(projectViewSchema),
  queue: z.array(topicItemSchema),
  activity: z.array(activityViewSchema),
});
export type Studio = z.infer<typeof studioSchema>;

// ─── Jobs and live events (F23) ────────────────────────────────────────────

export const jobListItemSchema = z.object({
  id: z.string(),
  queue: z.enum(QUEUE_NAMES),
  kind: z.string(),
  state: z.enum(JOB_STATES),
  progress: z.number().int(),
  phase: z.string().nullable().default(null),
  error: jobErrorSchema.nullable(),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  project: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  step: z.enum(STEP_KINDS).nullable(),
  /** A standalone animation's job: the clip it belongs to. */
  clip: z.object({ id: z.uuid(), title: z.string() }).nullable().default(null),
  /** A standalone speech's job: the speech it belongs to. */
  speech: z.object({ id: z.uuid(), title: z.string() }).nullable().default(null),
});
export type JobListItem = z.infer<typeof jobListItemSchema>;

/** What a permanent delete removed from disk. */
export const deletedSchema = z.object({ freedBytes: z.number().int().nonnegative() });
export type Deleted = z.infer<typeof deletedSchema>;

/** A page of a long list: `?page=2&pageSize=25`. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;
/** Filters and order for the Projects page. Status is where the project stands for you. */
export const PROJECT_SORTS = ["recent", "oldest", "title"] as const;
export const projectsQuerySchema = pageQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).default(""),
  status: z.enum(["in_progress", "waiting", "ready", "published"]).optional(),
  step: z.enum(STEP_KINDS).optional(),
  /** "2026-12": last updated in that month. */
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  sort: z.enum(PROJECT_SORTS).default("recent"),
});
export type ProjectsQuery = z.input<typeof projectsQuerySchema>;
export const projectPageSchema = z.object({
  projects: z.array(projectViewSchema),
  /** Projects matching the filters, across all pages. */
  total: z.number().int(),
  /** Every active project, whatever the filters. */
  all: z.number().int(),
  /** Months and steps that active projects have, for the filter menus. */
  months: z.array(z.string()),
  steps: z.array(z.enum(STEP_KINDS)),
});
export type ProjectPage = z.infer<typeof projectPageSchema>;

/** Waiting when a step needs you (a draft to review, or one that failed); else in progress. */
export function projectStatus(
  steps: readonly { state: (typeof STEP_STATES)[number] }[],
): "waiting" | "in_progress" {
  return steps.some((s) => s.state === "awaiting_review" || s.state === "failed")
    ? "waiting"
    : "in_progress";
}

export const jobPageSchema = z.object({
  jobs: z.array(jobListItemSchema),
  /** Every job matching the filter, across all pages. */
  total: z.number().int().default(0),
});

/** One server-sent event. The web app turns each into a cache refresh. */
export const studioEventSchema = z.object({
  type: z.enum(["job", "step", "project", "queue", "clip", "speech", "notification"]),
  projectId: z.uuid().optional(),
  clipId: z.uuid().optional(),
  speechId: z.uuid().optional(),
  jobId: z.string().optional(),
  step: z.enum(STEP_KINDS).optional(),
  state: z.string().optional(),
  progress: z.number().int().optional(),
  phase: z.string().optional(),
  /** The new notification, on a `notification` event (F25). */
  notification: notificationViewSchema.optional(),
});
export type StudioEvent = z.infer<typeof studioEventSchema>;

/** Redis pub/sub channel and replay list for a workspace's events. */
export const eventsChannel = (workspaceId: string) => `animatrix:events:${workspaceId}`;
