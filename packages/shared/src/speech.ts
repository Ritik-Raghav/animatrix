import { z } from "zod";
import { jobErrorSchema } from "./ai";
import { clipLines } from "./clip";
import { narrationSchema, narrationWarnings, type Narration } from "./narration";
import { defaultVoiceSchema, pronunciationSchema } from "./tts";

/*
 * Text to speech on its own (outside a project): the creator pastes text and the studio voices it
 * the way step 3 voices a script. Several takes per paragraph are checked for accuracy, pace and
 * drawl, the best is kept, failures are redone, and the master is built at the narration level
 * with every word aligned.
 */

export const SPEECH_TEXT_MAX = 20_000;
export const SPEECH_TAKES = [1, 2, 3, 5] as const;
export const speechPaceSchema = z.enum(["explainer", "short"]);
export type SpeechPace = z.infer<typeof speechPaceSchema>;

const textField = z
  .string()
  .trim()
  .min(1, "Write the text first.")
  .max(
    SPEECH_TEXT_MAX,
    `Keep the text under ${SPEECH_TEXT_MAX.toLocaleString("en-GB")} characters.`,
  );
const takesField = z.number().int().min(1).max(5);

export const createSpeechBodySchema = z.object({
  title: z.string().trim().max(120).optional(),
  text: textField,
  pace: speechPaceSchema.default("explainer"),
  takes: takesField.default(3),
});
export type CreateSpeechBody = z.input<typeof createSpeechBodySchema>;

/** Voice it again, optionally from new text, pace or number of takes. */
export const generateSpeechBodySchema = z.object({
  text: textField.optional(),
  pace: speechPaceSchema.optional(),
  takes: takesField.optional(),
});
export type GenerateSpeechBody = z.infer<typeof generateSpeechBodySchema>;

export const redoSpeechLineBodySchema = z.object({ lineId: z.uuid() });

/** What's stored on the speech: the text as lines, and the narration made from it. */
export const speechContentSchema = z.object({
  /** Changes whenever the text does; the narration records the one it was made from. */
  textId: z.uuid(),
  lines: z.array(z.object({ id: z.uuid(), text: z.string() })).min(1),
  pace: speechPaceSchema,
  takes: takesField,
  narration: narrationSchema.nullable().default(null),
});
export type SpeechContent = z.infer<typeof speechContentSchema>;

/** The text split into lines, a sentence each, with new ids. */
export function speechLines(text: string, id: () => string) {
  return clipLines(text).map((t) => ({ id: id(), text: t }));
}

/** Each line's warnings: its own, and those of the take it was cut from. */
export function lineWarnings(audio: Narration): Record<string, string[]> {
  const issues = narrationWarnings(audio);
  const out: Record<string, string[]> = {};
  for (const line of audio.lines) {
    const track =
      audio.tracks.find((t) => t.replacement && t.lineIds[0] === line.id) ??
      audio.tracks.find((t) => t.lineIds.includes(line.id));
    out[line.id] = [...new Set([...(issues[line.id] ?? []), ...(track ? (issues[track.selected] ?? []) : [])])]; // prettier-ignore
  }
  return out;
}

export const speechJobSchema = z.object({
  kind: z.literal("speech"),
  jobId: z.uuid(),
  workspaceId: z.uuid(),
  speechId: z.uuid(),
  request: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("generate"), takes: takesField }),
    z.object({ mode: z.literal("redo"), lineId: z.uuid(), takes: takesField }),
  ]),
  voice: defaultVoiceSchema,
  pronunciations: z.array(pronunciationSchema),
});
export type SpeechJob = z.infer<typeof speechJobSchema>;

export const speechViewSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  text: z.string(),
  pace: speechPaceSchema,
  takes: takesField,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The voice the current audio was made with. */
  voiceName: z.string().nullable(),
  audio: z
    .object({
      wav: z.string(),
      mp3: z.string(),
      duration: z.number(),
      peaks: z.array(z.number()),
    })
    .nullable(),
  /** True when the text changed after the audio was made. */
  outOfDate: z.boolean(),
  /** Every word with its time in the master, for the waveform player's transcript. */
  words: z.array(z.object({ w: z.string(), s: z.number(), e: z.number() })).default([]),
  lines: z.array(
    z.object({
      id: z.uuid(),
      text: z.string(),
      start: z.number().nullable(),
      duration: z.number().nullable(),
      warnings: z.array(z.string()),
    }),
  ),
  job: z
    .object({
      id: z.string(),
      state: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]),
      progress: z.number().int(),
      phase: z.string().nullable(),
      error: jobErrorSchema.nullable(),
      createdAt: z.iso.datetime(),
      /** The line being redone, for a redo. */
      lineId: z.uuid().nullable(),
    })
    .nullable(),
});
export type SpeechView = z.infer<typeof speechViewSchema>;
export const speechListSchema = z.object({
  speeches: z.array(speechViewSchema),
  /** Every speech, across all pages. */
  total: z.number().int().default(0),
});
