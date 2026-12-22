import { z } from "zod";
import { videoSpec, type VideoShape } from "./direction";

export const scriptSettingsSchema = z.object({
  // script_lint.py's estimate when no voice has been measured yet.
  wordsPerMinute: z.number().min(60).max(300).default(152),
  spellingVariant: z.enum(["british", "american"]).default("british"),
  dictionary: z.array(z.string().trim().min(1).max(64)).max(1000).default([]),
  minMinutes: z.number().positive().max(120).optional(),
  maxMinutes: z.number().positive().max(120).optional(),
});
export type ScriptSettings = z.infer<typeof scriptSettingsSchema>;
export function scriptSettings(profile: unknown) {
  return scriptSettingsSchema.safeParse(profile).data ?? scriptSettingsSchema.parse({});
}
/** The target length in seconds. The workspace's own range replaces the full length only. */
export function scriptRange(shape: VideoShape, s: ScriptSettings) {
  const spec = videoSpec(shape);
  if (
    spec === videoSpec("explainer") &&
    s.minMinutes &&
    s.maxMinutes &&
    s.maxMinutes >= s.minMinutes
  )
    return [60 * s.minMinutes, 60 * s.maxMinutes] as const;
  return spec.range;
}
export const scriptLineSchema = z.object({
  id: z.uuid(),
  section: z.string().max(160),
  text: z.string().max(400),
  visual: z.string().max(1500),
  job: z.string().max(1500),
  facts: z.array(z.int().positive()).max(30),
  transition: z.boolean(),
  surprise: z.boolean(),
  opens: z.string().max(100),
  closes: z.string().max(100),
});
export type ScriptLine = z.infer<typeof scriptLineSchema>;
export const scriptContentSchema = z
  .object({
    researchVersion: z.uuid(),
    /** What the title and thumbnail promise; the opening is checked against it (script_lint). */
    promise: z.string().max(300).optional(),
    lines: z.array(scriptLineSchema).min(1).max(300),
    /** The writer's reasons for warnings it kept (PLAYBOOK: "fix or explain every warning"). */
    notes: z
      .array(
        z.object({
          code: z.string().max(40),
          lineId: z.string().max(40),
          note: z.string().max(400),
        }),
      )
      .max(100)
      .optional(),
  })
  .refine(
    (s) => new Set(s.lines.map((l) => l.id)).size === s.lines.length,
    "Each line needs a unique ID.",
  );
export type ScriptContent = z.infer<typeof scriptContentSchema>;
const draftLine = z.object({
  beat: z.number(),
  /** The act this line belongs to: "Cold open", then each stop of the journey. */
  act: z.string(),
  text: z.string(),
  /** One or more of PLAYBOOK section 12's jobs. */
  jobs: z.array(z.enum(["surprise", "question", "answer", "stakes", "smile", "promise", "payoff"])),
  facts: z.array(z.number()),
  transition: z.boolean(),
  opens: z.string(),
  closes: z.string(),
});
export const scriptDraftSchema = z.object({
  /** What the title and thumbnail promise. */
  promise: z.string(),
  lines: z.array(draftLine),
});
/** A revision after the checker ran, with a reason for every warning kept. */
export const scriptRevisionSchema = scriptDraftSchema.extend({
  notes: z.array(z.object({ line: z.number(), code: z.string(), note: z.string() })),
});
export const rewriteInputSchema = z.object({
  action: z.enum(["tighten", "simplify", "visualise"]),
  text: z.string().min(1).max(400),
});
export type RewriteInput = z.infer<typeof rewriteInputSchema>;
export const rewriteOutputSchema = z.object({ text: z.string().trim().min(1).max(400) });
export const spellInputSchema = z.object({ texts: z.array(z.string().max(400)).max(300) });
export const spellResultSchema = z.object({
  words: z.array(z.string()),
  /** Words the dictionary knows only with a capital, for the names checks. */
  properNouns: z.array(z.string()).default([]),
});
/** Optional notes on findings kept at approval. Approval never requires them (PLAYBOOK step 2c). */
export const reasonsSchema = z.record(z.string().max(150), z.string().trim().max(200));
export function insertScriptLine(lines: ScriptLine[], index: number, id: string) {
  const next = lines.slice();
  next.splice(index + 1, 0, {
    id,
    section: lines[index]?.section ?? "",
    text: "",
    visual: "",
    job: "",
    facts: [],
    transition: false,
    surprise: false,
    opens: "",
    closes: "",
  });
  return next;
}
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const spokenSeconds = (text: string, wpm: number) => (wordCount(text) * 60) / wpm;
export const scriptWords = (s: string) =>
  s.match(/[a-zA-Z]+(?:['’][a-zA-Z]+)*/g)?.map((w) => w.replaceAll("’", "'")) ?? [];
export {
  fmt,
  JOBS,
  lintScript,
  lintScriptReport,
  type Finding,
  type ScriptContext,
  type ScriptStats,
} from "./script-lint";
