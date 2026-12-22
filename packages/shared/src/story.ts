import { z } from "zod";
import { GENRES, videoSpec, type Genre, type VideoShape } from "./direction";
import { SCIENCE_RULES, type LintRules } from "./lint-rules";
import { JOBS, lintScriptReport } from "./script-lint";
import { scriptSettings } from "./script";

/*
 * Steps 2a and 2b as the playbook runs them (PLAYBOOK sections 3 and 12): the hook lab writes
 * five genuinely different cold opens in the script format, each checked by script_lint, and
 * the beat sheet designs the whole video as beats, the chosen hook's lines first.
 */

export type Job = (typeof JOBS)[number];

/** Section 12's five kinds of hook: "5 genuinely different hooks, not 5 wordings of one". */
export const HOOK_TYPES = GENRES.science.hooks.map((h) => h.type);
/** What a hook's type is called: the genre's own words first, then any genre that has it. */
export function hookLabel(type: string, genre: Genre = "science") {
  const named = (g: Genre) => GENRES[g].hooks.find((h) => h.type === type)?.label;
  return named(genre) ?? (Object.keys(GENRES) as Genre[]).map(named).find(Boolean) ?? type;
}

const jobs = z.array(z.enum(JOBS));
const draftHookLine = z.object({
  text: z.string().describe("The narration, one line, numbers spelled out as spoken"),
  visual: z.string().describe("What the picture does: the metaphor and what changes on screen"),
  jobs: jobs.describe("The line's jobs"),
});
const draftHook = z.object({
  type: z.string(),
  promise: z.string().describe("What the title and thumbnail promise"),
  lines: z.array(draftHookLine).describe("The cold open, 3 to 6 lines, about 20 to 30 seconds"),
  why: z.string().describe("Why it works, in a sentence or two"),
  risk: z.string().describe("Its main risk, in a sentence"),
});
/** What the hook lab returns: one cold open of each of the genre's five types. */
export function hookDraftFor(genre: Genre) {
  const types = GENRES[genre].hooks.map((h) => h.type) as [string, ...string[]];
  return z.object({ hooks: z.array(draftHook.extend({ type: z.enum(types) })) });
}
export const hookDraftSchema = hookDraftFor("science");

const text = z.string().trim().min(1).max(400);
const detail = z.string().trim().min(1).max(1500);
const hookLineSchema = z.object({ text, visual: detail, jobs: jobs.min(1).max(7) });
/** Hooks written before the full cold opens were one opening line with one picture. */
function legacyHook(v: unknown) {
  if (!v || typeof v !== "object" || "lines" in v || !("opening" in v)) return v;
  const old = v as { style?: string; opening?: string; visual?: string };
  return {
    type: old.style ?? "paradox",
    promise: "",
    lines: [{ text: old.opening, visual: old.visual, jobs: ["surprise"] }],
    why: "",
    risk: "",
  };
}
export const hookSchema = z.preprocess(
  legacyHook,
  z.object({
    type: z.string().trim().min(1).max(60),
    promise: z.string().trim().max(300),
    lines: z.array(hookLineSchema).min(1).max(8),
    why: z.string().trim().max(1000),
    risk: z.string().trim().max(1000),
  }),
);
export type Hook = z.infer<typeof hookSchema>;
export const hooksContentSchema = z.object({
  hooks: z.array(hookSchema).min(1).max(5),
  wpm: z.number().positive().max(500),
});
export type HooksContent = z.infer<typeof hooksContentSchema>;

/** A hook as script content, so script_lint checks it the way it checks the script. */
export function hookScript(hook: Hook) {
  return {
    researchVersion: "",
    promise: hook.promise,
    lines: hook.lines.map((l, i) => ({
      id: `l${i + 1}`,
      section: "Cold open",
      text: l.text,
      visual: l.visual,
      job: l.jobs.join(", "),
      surprise: l.jobs.includes("surprise"),
      facts: [],
      transition: false,
      opens: "",
      closes: "",
    })),
  };
}

/** script_lint on one hook: findings by line number (0 for the whole hook) and its timing. */
export function lintHook(hook: Hook, wpm: number, shape: VideoShape, rules?: LintRules) {
  const { findings, stats } = lintScriptReport(hookScript(hook), {
    settings: scriptSettings({ wordsPerMinute: wpm }),
    ...(typeof shape === "string" ? { format: shape } : shape),
    rules,
    checkLength: false,
  });
  return {
    findings: findings.map((f) => ({ ...f, line: f.lineId ? Number(f.lineId.slice(1)) : 0 })),
    firstSurprise: stats.firstSurprise,
    end: stats.hookEnd,
  };
}

export function speechSeconds(line: string, wpm: number) {
  return (line.trim().split(/\s+/).filter(Boolean).length * 60) / wpm;
}

// ─── Beat sheet (step 2b) ────────────────────────────────────────────────────

const draftBeat = z.object({
  act: z.string().describe("The act this beat belongs to"),
  question: z.string().describe("The question the beat raises in the viewer"),
  visual: z.string().describe("The picture: a physical metaphor, not a diagram with labels"),
  change: z.string().describe("What changes on screen"),
  takeaway: z.string().describe("What the viewer understands when it does"),
  jobs: jobs.describe("The beat's jobs"),
  seconds: z.number().describe("Rough seconds"),
  onScreen: z.string().describe("At most one short on-screen text, or empty"),
  hero: z.boolean().describe("A shot beautiful enough to be a thumbnail"),
});
const draftOpening = draftBeat.pick({ question: true, change: true, takeaway: true, onScreen: true, hero: true }); // prettier-ignore
const visualRule = z.object({ element: z.string(), rule: z.string() });
export const beatDraftSchema = z.object({
  visualLanguage: z.array(visualRule).describe("One rule for each recurring element"),
  coldOpen: z.array(draftOpening).describe("One entry for each of the hook's lines, in order"),
  beats: z.array(draftBeat).describe("The beats after the cold open, in act order"),
});

/** Beats written before tags and acts had one free-text job and a surprise flag. */
function legacyBeat(v: unknown) {
  if (!v || typeof v !== "object" || Array.isArray((v as { jobs?: unknown }).jobs)) return v;
  const old = v as { job?: string; surprise?: boolean };
  const found = JOBS.filter((j) => old.job?.toLowerCase().includes(j));
  const tags = [...new Set<Job>([...(old.surprise ? ["surprise" as const] : []), ...found])];
  return { ...v, act: "", jobs: tags.length ? tags : ["answer"] };
}
const beatSchema = z.preprocess(
  legacyBeat,
  z.object({
    act: z.string().trim().max(160).default(""),
    question: detail,
    visual: detail,
    change: detail,
    takeaway: detail,
    jobs: jobs.min(1).max(7),
    seconds: z.int().positive().max(840),
    onScreen: z.string().trim().max(300).default(""),
    hero: z.boolean().default(false),
    /** The narration fixed by the chosen hook: only the cold open's beats have it. */
    line: z.string().trim().max(400).optional(),
  }),
);
export type Beat = z.infer<typeof beatSchema>;
export const beatsContentSchema = z.object({
  visualLanguage: z
    .array(z.object({ element: z.string().trim().min(1).max(80), rule: detail }))
    .max(16)
    .default([]),
  beats: z.array(beatSchema).min(2).max(120),
});
export type BeatsContent = z.infer<typeof beatsContentSchema>;

export const isSurprise = (b: Pick<Beat, "jobs">) => b.jobs.includes("surprise");

/** The cold open's beats: one per line of the chosen hook, "fixed from hook A" (video 4). */
export function openingBeats(
  hook: Hook,
  wpm: number,
  notes: z.infer<typeof draftOpening>[] = [],
): Beat[] {
  return hook.lines.map((l, i) => {
    const n = notes[i];
    return {
      act: "Cold open",
      question: n?.question.trim() || l.text,
      visual: l.visual,
      change: n?.change.trim() || l.visual,
      takeaway: n?.takeaway.trim() || l.text,
      jobs: l.jobs,
      seconds: Math.max(1, Math.round(speechSeconds(l.text, wpm))),
      onScreen: n?.onScreen.trim() ?? "",
      hero: n?.hero ?? false,
      line: l.text,
    };
  });
}

/** How many leading beats come from the hook and stay fixed. */
export const fixedBeats = (beats: Beat[]) => {
  const i = beats.findIndex((b) => b.line === undefined);
  return i < 0 ? beats.length : i;
};

/** Whether the sheet still starts with the chosen hook, line for line, and only there. */
export function opensWithHook(beats: Beat[], hook: Hook) {
  const n = fixedBeats(beats);
  return (
    n === hook.lines.length &&
    hook.lines.every((l, i) => beats[i]!.line === l.text) &&
    beats.slice(n).every((b) => b.line === undefined)
  );
}

/**
 * What keeps viewers, over time, as script_lint counts it. For science that's surprises: a gap
 * over 45 s is a warning and over 60 s an error ("a surprise every 30–45 s, never more than 60 s
 * apart"). A genre without such a rhythm (a how-to) has no gaps.
 */
export function pacing(
  beats: Pick<Beat, "jobs" | "seconds">[],
  { pulse }: Pick<LintRules, "pulse"> = SCIENCE_RULES,
) {
  let total = 0,
    last = 0;
  const gaps: { start: number; end: number; severity: "warning" | "error" }[] = [];
  const gap = (start: number, end: number) => {
    if (pulse && end - start > pulse.warn)
      gaps.push({ start, end, severity: end - start > pulse.error ? "error" : "warning" });
  };
  const starts = beats.map((b) => {
    const start = total;
    if (b.jobs.some((j) => pulse?.jobs.includes(j))) {
      gap(last, start);
      last = start;
    }
    total += b.seconds;
    return start;
  });
  gap(last, total);
  return { starts, gaps, total };
}

/** The estimated finished length: the beats plus the end screen (a Short has none). */
export function finalSeconds(total: number, shape: VideoShape) {
  return total + videoSpec(shape).endScreen;
}

export function moveBeat(beats: Beat[], from: number, to: number) {
  const first = fixedBeats(beats);
  if (from < first || from >= beats.length || to < first || to >= beats.length || from === to)
    return beats;
  const updated = beats.slice();
  updated.splice(to, 0, ...updated.splice(from, 1));
  return updated;
}
export function splitBeat(beats: Beat[], i: number) {
  const b = beats[i];
  if (!b || i < fixedBeats(beats) || b.seconds < 2 || beats.length >= 120) return beats;
  const updated = beats.slice();
  updated.splice(
    i,
    1,
    { ...b, seconds: Math.ceil(b.seconds / 2) },
    {
      ...b,
      seconds: Math.floor(b.seconds / 2),
      jobs: b.jobs.filter((j) => j !== "surprise").length
        ? b.jobs.filter((j) => j !== "surprise")
        : ["answer"],
      hero: false,
    },
  );
  return updated;
}
export function mergeBeat(beats: Beat[], i: number) {
  const a = beats[i],
    b = beats[i + 1];
  if (!a || !b || i < fixedBeats(beats)) return beats;
  const combined = (k: "question" | "visual" | "change" | "takeaway" | "onScreen") =>
    a[k] === b[k] || !b[k] ? a[k] : !a[k] ? b[k] : a[k] + " " + b[k];
  const updated = beats.slice();
  updated.splice(i, 2, {
    act: a.act,
    question: combined("question"),
    visual: combined("visual"),
    change: combined("change"),
    takeaway: combined("takeaway"),
    jobs: [...new Set([...a.jobs, ...b.jobs])],
    seconds: a.seconds + b.seconds,
    onScreen: combined("onScreen").slice(0, 300),
    hero: a.hero || b.hero,
  });
  return updated;
}
