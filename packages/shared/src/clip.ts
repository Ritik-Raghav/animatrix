import { z } from "zod";
import { jobErrorSchema } from "./ai";
import { issueSchema, type BatchRange, type VideoClock } from "./animation";
import { TONE_IDS } from "./direction";
import { wordCount } from "./script";
import { studioFrame, studioProfile } from "./studio";

/*
 * Animation on its own (outside a project): the creator types a script, picks a length and a
 * shape, and the animator writes Remotion scenes for it with the same kit, rules and checks as
 * step 6. There's no narration yet, so the script's sentences are spread across the length and
 * each word gets an estimated time: the scenes still time their motion to words (`W`, `L`).
 */

export const CLIP_SECONDS = { min: 5, max: 300 } as const;
export const CLIP_SCRIPT_MAX = 6000;
/** Lengths offered as one click; any whole number of seconds in range works. */
export const CLIP_PRESETS = [15, 30, 60, 90, 120] as const;
export const CLIP_QUALITIES = ["1080p", "4k"] as const;
export type ClipQuality = (typeof CLIP_QUALITIES)[number];
export const clipFormatSchema = z.enum(["explainer", "short"]);
export type ClipFormat = z.infer<typeof clipFormatSchema>;

/** Silence before the first line and after the last one. */
const LEAD = 0.5;
const TAIL = 0.5;
/** A breath between sentences, as a share of the time left after the words. */
const GAP = 0.25;

const round = (s: number) => Math.round(s * 1000) / 1000;
const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);

/** Lines in the creator's order: paragraphs first, then sentences inside them. */
export function clipLines(script: string): string[] {
  return script
    .split(/\n+/)
    .flatMap((p) => p.split(/(?<=[.!?…])\s+(?=\S)/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** How fast the script would be read aloud at this length, in words a minute. */
export const wordsPerMinute = (script: string, seconds: number) =>
  Math.round((wordCount(script) / Math.max(1, seconds - LEAD - TAIL)) * 60);

/** A clock for the clip: each sentence gets time by its word count, each word by its length. */
export function clipClock(script: string, seconds: number): VideoClock {
  const texts = clipLines(script);
  const weights = texts.map((t) => Math.max(2, wordCount(t)));
  const total = weights.reduce((a, b) => a + b, 0);
  const available = Math.max(1, seconds - LEAD - TAIL);
  const gap = texts.length > 1 ? Math.min(0.6, (available * GAP) / (texts.length - 1)) : 0;
  const speaking = available - gap * (texts.length - 1);
  let at = LEAD;
  const lines = texts.map((text, i) => {
    const duration = (speaking * weights[i]!) / total;
    const start = round(at);
    const end = round(at + duration);
    at = end + gap;
    const words = wordsOf(text);
    const chars = words.reduce((a, w) => a + w.length + 1, 0);
    let t = 0;
    const id = `s${String(i + 1).padStart(2, "0")}`;
    return {
      id,
      lineId: id,
      section: "clip",
      text,
      start,
      end,
      startF: studioFrame(start),
      endF: studioFrame(end),
      sourceStart: start,
      words: words.map((w) => {
        const s = round((t / chars) * duration);
        t += w.length + 1;
        return { w, s, e: round((t / chars) * duration) };
      }),
    };
  });
  return {
    fps: studioProfile.fps,
    lines,
    title: null,
    cues: [],
    endScreen: null,
    totalFrames: studioFrame(seconds),
  };
}

/** The whole clip is one batch. */
export function clipBatch(clock: VideoClock): BatchRange {
  return {
    index: 0,
    firstLine: clock.lines[0]!.id,
    lastLine: clock.lines.at(-1)!.id,
    startF: 0,
    endF: clock.totalFrames - 1,
    sections: ["clip"],
  };
}

export const clipTitle = (script: string) => {
  const words = wordsOf(clipLines(script)[0] ?? "").slice(0, 8);
  return (words.join(" ").replace(/[.,;:!?…]+$/, "") || "Untitled animation").slice(0, 120);
};

const scriptField = z
  .string()
  .trim()
  .min(1, "Write the script first.")
  .max(CLIP_SCRIPT_MAX, `Keep the script under ${CLIP_SCRIPT_MAX} characters.`);
const secondsField = z
  .number()
  .int()
  .min(CLIP_SECONDS.min, `Make it at least ${CLIP_SECONDS.min} seconds.`)
  .max(CLIP_SECONDS.max, `Keep it to ${CLIP_SECONDS.max / 60} minutes or less.`);

const toneField = z.enum(TONE_IDS);
export const createClipBodySchema = z.object({
  title: z.string().trim().max(120).optional(),
  script: scriptField,
  seconds: secondsField,
  format: clipFormatSchema,
  tone: toneField.default("curious"),
});
export type CreateClipBody = z.input<typeof createClipBodySchema>;

/** Generate again, optionally with a new script, length or shape and a note on what to change. */
export const generateClipBodySchema = z.object({
  script: scriptField.optional(),
  seconds: secondsField.optional(),
  format: clipFormatSchema.optional(),
  tone: toneField.optional(),
  note: z.string().trim().max(2000).optional(),
});
export type GenerateClipBody = z.infer<typeof generateClipBodySchema>;

export const renderClipBodySchema = z.object({ quality: z.enum(CLIP_QUALITIES) });

/** What the clip's generations and renders produced, kept on the clip. */
export const clipContentSchema = z.object({
  /** The mood the animator draws in. */
  tone: toneField.default("curious"),
  /** Storage key of the quarter-size preview. */
  preview: z.string().nullable().default(null),
  /** The settings the preview was made from, to tell when it's out of date. */
  madeFrom: z
    .object({
      script: z.string(),
      seconds: z.number(),
      format: clipFormatSchema,
      tone: toneField.default("curious"),
    })
    .nullable()
    .default(null),
  renders: z
    .array(
      z.object({
        quality: z.enum(CLIP_QUALITIES),
        key: z.string(),
        revision: z.number().int(),
        bytes: z.number().int(),
        at: z.iso.datetime(),
      }),
    )
    .default([]),
  summary: z.string().default(""),
  warnings: z.array(z.string()).default([]),
  errors: z.array(z.string()).default([]),
  audit: z.array(issueSchema).default([]),
  revision: z.number().int().default(0),
});
export type ClipContent = z.infer<typeof clipContentSchema>;

export const clipJobViewSchema = z.object({
  id: z.string(),
  kind: z.enum(["clip_generate", "clip_render"]),
  state: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]),
  progress: z.number().int(),
  phase: z.string().nullable(),
  error: jobErrorSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type ClipJobView = z.infer<typeof clipJobViewSchema>;

export const clipViewSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  script: z.string(),
  seconds: z.number().int(),
  format: clipFormatSchema,
  tone: toneField,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** Media URLs, relative to the API. */
  preview: z.string().nullable(),
  renders: z.array(
    z.object({
      quality: z.enum(CLIP_QUALITIES),
      url: z.string(),
      bytes: z.number().int(),
      /** False once the animation was generated again after this render. */
      current: z.boolean(),
      at: z.iso.datetime(),
    }),
  ),
  /** True when the script, length, shape or tone changed after the preview was made. */
  outOfDate: z.boolean(),
  summary: z.string(),
  warnings: z.array(z.string()),
  revision: z.number().int(),
  /** The latest job, while it runs and after it ends. */
  job: clipJobViewSchema.nullable(),
});
export type ClipView = z.infer<typeof clipViewSchema>;
export const clipListSchema = z.object({
  clips: z.array(clipViewSchema),
  /** Every animation, across all pages. */
  total: z.number().int().default(0),
});
