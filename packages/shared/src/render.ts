import { z } from "zod";
export const renderPresetSchema = z.enum(["4k60", "1080p60", "4k30", "1080p30"]);
export type RenderPreset = z.infer<typeof renderPresetSchema>;
export const checkSchema = z.object({
  name: z.string().max(120),
  status: z.enum(["pass", "warn", "fail"]),
  detail: z.string().max(2000),
  frame: z.int().nonnegative().nullable(),
});
export type RenderCheck = z.infer<typeof checkSchema>;
export const renderSchema = z.object({
  jobId: z.uuid(),
  soundId: z.uuid(),
  animationId: z.uuid(),
  timingId: z.uuid(),
  preset: renderPresetSchema,
  width: z.int().positive(),
  height: z.int().positive(),
  fps: z.union([z.literal(60), z.literal(30)]),
  frames: z.int().positive(),
  bytes: z.int().positive(),
  chunks: z.int().positive(),
  reused: z.int().nonnegative(),
  software: z.array(z.int()),
  checks: z.array(checkSchema).min(1).max(300),
  override: z.string().max(200).nullable(),
});
export type RenderReport = z.infer<typeof renderSchema>;
export function renderSpecification(preset: RenderPreset, totalFrames: number, vertical: boolean) {
  const wide = preset.startsWith("4k") ? 3840 : 1920,
    short = (wide * 9) / 16;
  const fps = preset.endsWith("60") ? 60 : 30;
  return {
    width: vertical ? short : wide,
    height: vertical ? wide : short,
    fps,
    frames: Math.ceil(totalFrames / (60 / fps)),
  } as const;
}
export function renderReview(report: RenderReport, reason?: string) {
  const override = reason?.trim() || null;
  return report.checks.some((c) => c.status === "fail") && !override
    ? null
    : { ...report, override };
}
