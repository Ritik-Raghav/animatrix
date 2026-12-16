import { z } from "zod";
import { durationRange, type ResearchContent } from "./research";

export const scriptSettingsSchema = z.object({
  wordsPerMinute: z.number().min(60).max(300).default(150),
  spellingVariant: z.enum(["british", "american"]).default("british"),
  dictionary: z.array(z.string().trim().min(1).max(64)).max(1000).default([]),
  minMinutes: z.number().positive().max(120).optional(),
  maxMinutes: z.number().positive().max(120).optional(),
});
export type ScriptSettings = z.infer<typeof scriptSettingsSchema>;
export function scriptSettings(profile: unknown) {
  return scriptSettingsSchema.safeParse(profile).data ?? scriptSettingsSchema.parse({});
}
export function scriptRange(format: "short" | "explainer", s: ScriptSettings) {
  if (format === "explainer" && s.minMinutes && s.maxMinutes && s.maxMinutes >= s.minMinutes)
    return [60 * s.minMinutes, 60 * s.maxMinutes] as const;
  return durationRange(format);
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
    lines: z.array(scriptLineSchema).min(1).max(300),
  })
  .refine(
    (s) => new Set(s.lines.map((l) => l.id)).size === s.lines.length,
    "Each line needs a unique ID.",
  );
export type ScriptContent = z.infer<typeof scriptContentSchema>;
export const scriptDraftSchema = z.object({
  lines: z.array(
    z.object({
      beat: z.number(),
      text: z.string(),
      facts: z.array(z.number()),
      transition: z.boolean(),
      opens: z.string(),
      closes: z.string(),
    }),
  ),
});
export const rewriteInputSchema = z.object({
  action: z.enum(["tighten", "simplify", "visualise"]),
  text: z.string().min(1).max(400),
});
export type RewriteInput = z.infer<typeof rewriteInputSchema>;
export const rewriteOutputSchema = z.object({ text: z.string().trim().min(1).max(400) });
export const spellInputSchema = z.object({ texts: z.array(z.string().max(400)).max(300) });
export const spellResultSchema = z.object({ words: z.array(z.string()) });
export const reasonsSchema = z.record(z.string().max(150), z.string().trim().min(3).max(200));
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
export type Finding = {
  id: string;
  lineId: string;
  severity: "error" | "warning";
  message: string;
  word?: string;
};
export type ScriptContext = {
  settings: ScriptSettings;
  format: "short" | "explainer";
  facts: ResearchContent["facts"];
  researchVersion: string;
  misspelled?: string[];
};
const units =
  /(?:\b(?:km|cm|mm|kg|mg|mph|kph|mL|Hz|kHz|MHz|GHz|kW|ms|km\/h|m\/s|°C|°F)\b|[%°]|\d\s*[msgl]\b)/i;
export function lintScript(content: ScriptContent, ctx: ScriptContext) {
  const { lines } = content;
  const results: Finding[] = [];
  const { wordsPerMinute: wpm } = ctx.settings;
  const unknown = new Set(ctx.misspelled?.map((w) => w.toLowerCase()));
  const allowed = new Set(ctx.settings.dictionary.map((w) => w.toLowerCase()));
  const variant =
    ctx.settings.spellingVariant === "british"
      ? ["color", "center", "meter", "kilometer", "behavior", "favorite"]
      : ["colour", "centre", "metre", "kilometre", "behaviour", "favourite"];
  const pending = new Map<string, ScriptLine>();
  const names = new Set<string>();
  let elapsed = 0,
    last = 0,
    gap = false;
  function report(
    l: ScriptLine,
    rule: string,
    message: string,
    severity: Finding["severity"] = "warning",
    word?: string,
  ) {
    results.push({
      id: l.id + "-" + rule,
      lineId: l.id,
      message,
      severity,
      ...(word ? { word } : {}),
    });
  }
  const first = lines[0]!;
  if (ctx.researchVersion !== content.researchVersion)
    report(first, "research", "Research changed. Review and reconnect the citations.", "error");
  if (spokenSeconds(first.text, wpm) > 5)
    report(first, "hook", "Land the opening in five seconds.", "error");
  if (!lines.some((l) => l.facts.length && !l.transition))
    report(first, "sources", "Cite at least one research fact.", "error");
  for (const [i, l] of lines.entries()) {
    const text = l.text.trim();
    if (!text || !l.section.trim() || !l.visual.trim() || !l.job.trim())
      report(l, "empty", "Complete narration, section, visual and job.", "error");
    if (l.surprise) {
      last = elapsed;
      gap = false;
    }
    if (elapsed < 30) {
      for (const match of text.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g)) names.add(match[0]);
      if (names.size > 2 && !results.some((f) => f.id.endsWith("-names")))
        report(l, "names", "Introduce fewer names in the first thirty seconds.");
    }
    elapsed += spokenSeconds(text, wpm);
    if (elapsed - last > 45 && !gap) {
      report(l, "gap", "More than 45 seconds without a surprise.");
      gap = true;
    }
    if (
      (i === 0 || lines[i - 1]?.section === first.section) &&
      l.section === first.section &&
      elapsed > 15 &&
      !results.some((f) => f.id.endsWith("-cold"))
    )
      report(l, "cold", "Keep the cold open under fifteen seconds.");
    if (text.split(/[.!?]+/).some((s) => wordCount(s) > 25))
      report(l, "sentence", "Break up the sentence over 25 words.");
    if (/^(?:1\d{3}|20\d\d|21\d\d)\b/.test(text))
      report(l, "year", "Lead with the story before the year.");
    if (/\d/.test(text)) report(l, "number", "Write numbers as spoken.", "error");
    if (units.test(text)) report(l, "unit", "Spell out the unit as spoken.", "error");
    if (
      (!l.transition && !l.facts.length) ||
      l.facts.some((n) => {
        const f = ctx.facts[n - 1];
        return !f || f.disputed || f.verifiedBy === "unverified";
      })
    )
      report(l, "fact", "Link the claim to an undisputed, checked fact.", "error");
    const close = l.closes.trim().toLowerCase(),
      open = l.opens.trim().toLowerCase();
    if (close && !pending.delete(close))
      report(l, "close", "This payoff has no earlier matching setup.");
    if (open) {
      if (pending.has(open)) report(l, "duplicate", "Give each setup a distinct name.");
      pending.set(open, l);
    }
    const seen = new Set<string>();
    for (const raw of scriptWords(text)) {
      const word = raw.toLowerCase();
      if (word.length > 64 || allowed.has(word) || seen.has(word)) continue;
      seen.add(word);
      if (variant.includes(word) || unknown.has(word))
        report(
          l,
          "spell-" + word,
          `Check “${raw}” in ${ctx.settings.spellingVariant === "british" ? "British" : "American"} English.`,
          "warning",
          word,
        );
    }
  }
  for (const l of pending.values()) report(l, "loop", `Close the loop “${l.opens}”.`, "error");
  const [min, max] = scriptRange(ctx.format, ctx.settings);
  if (elapsed < min - 1e-6 || elapsed > max + 1e-6)
    report(
      first,
      "length",
      `Aim for ${Math.ceil((min * wpm) / 60)}–${Math.floor((max * wpm) / 60)} words at ${wpm} wpm.`,
      "error",
    );
  return results;
}
