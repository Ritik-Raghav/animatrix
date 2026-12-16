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
export const researchDraftSchema = z.object({
  facts: z.array(
    z.object({
      claim: z.string(),
      value: z.string(),
      quote: z.string(),
      source: z.number(),
      confidence,
    }),
  ),
  acts: z.array(z.object({ title: z.string(), summary: z.string(), seconds: z.number() })),
});
const line = z.string().trim().min(1).max(1000);
export const researchContentSchema = z.object({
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
    .max(30),
  acts: z
    .array(z.object({ title: line, summary: line, seconds: z.int().positive().max(840) }))
    .min(2)
    .max(10),
  warnings: z.array(line).max(12),
});
export type ResearchContent = z.infer<typeof researchContentSchema>;
export function durationRange(format: "explainer" | "short") {
  return format === "short" ? ([30, 60] as const) : ([600, 840] as const);
}
export function totalSeconds({ acts }: Pick<ResearchContent, "acts">) {
  return acts.reduce((sum, a) => sum + a.seconds, 0);
}
