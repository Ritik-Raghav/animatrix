import { z } from "zod";

export const sourceUrl = z
  .url({ protocol: /^https?$/ })
  .max(4096)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const u = new URL(value);
    return !u.username && !u.password && !u.port;
  }, "Use a public HTTP or HTTPS link without credentials or a custom port.");

export const pdfPagesSchema = z
  .array(z.string().max(30000))
  .min(1)
  .max(100)
  .refine((p) => p.join("").trim().length > 0 && p.join("").length <= 30000);
export const autoResearchProviderSchema = z.enum(["claudeCode", "codex"]);
export type AutoResearchProvider = z.infer<typeof autoResearchProviderSchema>;
export const researchInputSchema = z
  .object({
    search: z.boolean(),
    autoProvider: autoResearchProviderSchema.optional(),
    urls: z.array(sourceUrl).max(5),
    pdfs: z
      .array(z.object({ name: z.string().trim().min(1).max(255), pages: pdfPagesSchema }))
      .max(3),
  })
  .refine(
    (x) => x.search || x.urls.length + x.pdfs.length > 0,
    "Add a link or PDF, or enable search.",
  )
  .refine((x) => !x.autoProvider || x.search, "Auto research requires web search.");
export type ResearchInput = z.infer<typeof researchInputSchema>;

const confidence = z.enum(["low", "medium", "high"]);
/*
 * Step 1 as research.md has it (PLAYBOOK section 3 and 12): the one-sentence idea, the journey
 * (destination and progress device), the packaging decided before the script, the story beats
 * grouped into acts with rough lengths and key visuals, and the facts with their sources.
 */
const story = {
  idea: z.string().describe("The one-sentence idea of the whole video"),
  destination: z.string().describe("Where the journey ends, named in the hook"),
  progress: z.string().describe("The on-screen device that shows the viewer's progress"),
  titles: z.array(z.string()).describe("2 to 4 title options, best first"),
  thumbnails: z
    .array(z.string())
    .describe("2 or 3 thumbnail concepts: the picture and its 1 to 3 words"),
};
export const researchDraftSchema = z.object({
  ...story,
  facts: z.array(
    z.object({
      claim: z.string(),
      value: z.string(),
      quote: z.string(),
      source: z.number(),
      confidence,
    }),
  ),
  acts: z.array(
    z.object({
      title: z.string(),
      summary: z.string().describe("The story beats of the act, in order"),
      visuals: z.string().describe("The key visuals of the act"),
      seconds: z.number(),
    }),
  ),
});
const line = z.string().trim().min(1).max(1000);
const optionalLine = z.string().trim().max(1000).optional();
export const researchContentSchema = z.object({
  idea: optionalLine,
  destination: optionalLine,
  progress: optionalLine,
  titles: z.array(line).max(6).optional(),
  thumbnails: z.array(line).max(6).optional(),
  facts: z
    .array(
      z.object({
        claim: line,
        value: z.string().max(250),
        quote: line,
        confidence,
        source: z.union([sourceUrl, z.object({ name: line, page: z.int().positive() })]),
        verifiedBy: z.enum(["ai", "user", "unverified"]),
        disputed: z.boolean(),
      }),
    )
    .min(1)
    .max(60),
  acts: z
    .array(
      z.object({
        title: line,
        summary: z.string().trim().min(1).max(3000),
        visuals: z.string().trim().max(2000).optional(),
        seconds: z.int().positive().max(840),
      }),
    )
    .min(2)
    .max(16),
  warnings: z.array(line).max(12),
});
export type ResearchContent = z.infer<typeof researchContentSchema>;
export function durationRange(format: "explainer" | "short") {
  return format === "short" ? ([30, 60] as const) : ([600, 840] as const);
}
/** The length rule as a note, never a block: the creator decides (PLAYBOOK section 12). */
export function lengthNote(seconds: number, format: "explainer" | "short") {
  const [min, max] = durationRange(format);
  if (seconds >= min && seconds <= max) return null;
  const clock = (s: number) =>
    Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
  return format === "short"
    ? `This runs ${clock(seconds)}; a Short runs 30 to 60 seconds.`
    : `This runs ${clock(seconds)}; the length rule is 10 to 14 minutes, filled with more story, never padding.`;
}
export function totalSeconds({ acts }: Pick<ResearchContent, "acts">) {
  return acts.reduce((sum, a) => sum + a.seconds, 0);
}
