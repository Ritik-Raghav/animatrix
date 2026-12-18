import { z } from "zod";
import { defaultVoiceSchema, pronunciationSchema } from "./tts";
import { takeQcSchema, voiceRefSchema, alignedWordSchema } from "./tools";
import type { ScriptLine } from "./script";

export const recordingLimit = 500 * 1024 * 1024;
export const recordingUploadSchema = z.object({ recordingId: z.uuid() });
const narrator = z.union([
  defaultVoiceSchema,
  z.object({ provider: z.literal("recording"), voiceName: z.literal("My voice") }),
]);

export const narrationRequestSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("recording"), recordingIds: z.array(z.uuid()).min(1).max(300) }),
  z.object({ mode: z.literal("generate"), takes: z.int().min(1).max(10) }),
  z.object({ mode: z.literal("redo"), lineId: z.uuid(), takes: z.int().min(1).max(10) }),
  z.object({ mode: z.literal("pick"), takeId: z.uuid() }),
]);
export type NarrationRequest = z.infer<typeof narrationRequestSchema>;
export const narrationJobSchema = z.object({
  kind: z.literal("narration"),
  jobId: z.uuid(),
  workspaceId: z.uuid(),
  projectId: z.uuid(),
  stepId: z.uuid(),
  request: narrationRequestSchema,
  voice: narrator,
  pronunciations: z.array(pronunciationSchema),
});
export type NarrationJob = z.infer<typeof narrationJobSchema>;
export const trackSchema = z.object({
  lineIds: z.array(z.uuid()).min(1),
  replacement: z.boolean(),
  selected: z.uuid(),
  takes: z.array(takeQcSchema.extend({ id: z.uuid(), seed: z.number() })).min(1),
});
export type Track = z.infer<typeof trackSchema>;
export const narrationSchema = z.object({
  scriptId: z.uuid(),
  buildId: z.uuid(),
  peaks: z.array(z.number()),
  voice: narrator,
  pronunciations: z.array(pronunciationSchema),
  ref: voiceRefSchema,
  tracks: z.array(trackSchema).min(1),
  duration: z.number(),
  lines: z
    .array(
      z.object({
        id: z.uuid(),
        start: z.number(),
        duration: z.number(),
        warnings: z.array(z.string()),
        words: z.array(alignedWordSchema),
      }),
    )
    .min(1),
  overrides: z.record(z.string(), z.string()).optional(),
});
export type Narration = z.infer<typeof narrationSchema>;
export function paragraphs<L extends Pick<ScriptLine, "section" | "text">>(lines: L[]) {
  const groups: L[][] = [];
  for (const line of lines) {
    const group = groups.at(-1);
    if (
      group &&
      group[0]?.section === line.section &&
      group.reduce((n, l) => n + l.text.length + 1, 0) + line.text.length <= 400
    )
      group.push(line);
    else groups.push([line]);
  }
  return groups;
}
export function narrationWarnings(audio: Narration) {
  const issues: Record<string, string[]> = {};
  for (const t of audio.tracks) {
    const take = t.takes.find((x) => x.id === t.selected);
    if (!take) throw new Error("Missing take");
    if (!take.pass) {
      const details = [
        ...take.mismatch,
        ...take.drawl.issues,
        ...take.effort.issues,
        ...take.lineIssues,
        ...take.health.issues,
      ];
      issues[t.selected] = details.length ? details : ["Check the pace, pauses and transcript."];
    }
  }
  for (const l of audio.lines) if (l.warnings.length) issues[l.id] = l.warnings;
  return issues;
}
