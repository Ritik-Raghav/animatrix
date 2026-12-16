import { studioFrame, studioProfile } from "./studio";
import { z } from "zod";
import type { Timeline } from "./timeline";

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
// video-studio: present/look.ts and shared/theme.ts.
// These colours belong only to the video canvas, never to the application chrome.
export const studioPalette = {
  background: "#04070F",
  primary: "#33D4F2",
  accent: "#FFB238",
  text: "#F2F5FB",
  secondary: "#FF4F9E",
  shadow: "#13265A",
};
export const brightPalette = {
  background: "#1E1650",
  primary: "#5FE1E8",
  accent: "#FFB547",
  text: "#FFFFFF",
  secondary: "#FF4FA3",
  shadow: "#4C3A86",
};
export const artDirection = z.enum(["mixed", "neon", "flat", "studio", "print"]);
const treatment = z.enum(["neon", "flat"]);
const palette = z.object({
  background: hex,
  primary: hex,
  accent: hex,
  text: hex,
  secondary: hex,
  shadow: hex,
});
const roles = palette.keyof();
export function projectPalette(brand: unknown) {
  const colours = { ...studioPalette };
  const saved = z.object({ palette: z.unknown() }).safeParse(brand).data?.palette;
  for (const entry of Array.isArray(saved) ? saved : []) {
    const item = z.object({ role: roles, hex: hex }).safeParse(entry).data;
    if (item) colours[item.role] = item.hex;
  }
  return palette.partial().safeParse(saved).success
    ? { ...colours, ...palette.partial().parse(saved) }
    : colours;
}

// Path data only, never HTML, script, filters, foreign resources or generated code.
const path = z
  .string()
  .min(4)
  .max(1600)
  .regex(/^M[0-9 .,+MLQCZ-]+$/);
const layer = z.object({ d: path, colour: roles, stroke: z.number().min(0).max(12) });
export const modelBookSchema = z.object({
  direction: z.string().trim().min(1).max(500),
  models: z
    .array(
      z.object({ name: z.string().trim().min(1).max(60), layers: z.array(layer).min(3).max(36) }),
    )
    .min(1)
    .max(24),
});
export const boardSchema = z.object({
  title: z.string().trim().min(1).max(70),
  label: z.string().max(32),
  motion: z.enum(["push", "pull", "left", "right", "still"]),
  objects: z
    .array(
      z.object({
        model: z.int().min(0).max(23),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
        size: z.number().min(5).max(180),
        angle: z.number().min(-360).max(360),
      }),
    )
    .min(1)
    .max(14),
});
export const boardBatchSchema = z.object({
  boards: z.array(boardSchema.extend({ treatment })).min(1).max(32),
});
export const styleFramesSchema = modelBookSchema
  .extend({
    timingId: z.uuid(),
    colours: palette,
    look: artDirection,
    boards: z
      .array(
        boardSchema.extend({
          treatment: treatment.optional(),
          start: z.number().nonnegative(),
          lineId: z.uuid(),
          keyframe: z.boolean(),
          comment: z.string().max(1000),
          review: z.enum(["pending", "approved", "changes"]),
        }),
      )
      .min(1)
      .max(2300),
  })
  .refine(
    (s) =>
      s.boards.every(
        (b, i) =>
          b.objects.every((o) => o.model < s.models.length) &&
          (i === 0 ? b.start === 0 : b.start > s.boards[i - 1]!.start),
      ),
    "Invalid shot or model reference.",
  );
export type StyleFrames = z.infer<typeof styleFramesSchema>;
export type Board = StyleFrames["boards"][number];
export function stylePlan(t: Timeline) {
  const starts = new Map<number, string>();
  t.lines.forEach((l, i) => starts.set(i ? l.start : 0, l.lineId));
  for (const c of t.cues) if (c.time < t.total) starts.set(c.time, c.lineId);
  // Short readings can have fewer than eight lines. Split at the nearest spoken word.
  const words = t.lines.flatMap((l) =>
    l.words.map((w) => ({ start: Math.round((l.start + w.s) * 1000) / 1000, lineId: l.lineId })),
  );
  while (starts.size < 8) {
    const times = [...starts.keys()].sort((a, b) => a - b);
    const left = times.reduce(
      (best, s, i) =>
        (times[i + 1] ?? t.total) - s > best.span
          ? { s, span: (times[i + 1] ?? t.total) - s }
          : best,
      { s: 0, span: 0 },
    );
    const middle = left.s + left.span / 2;
    const closest = words
      .filter((w) => Math.abs(w.start - middle) < left.span * 0.35)
      .sort((a, b) => Math.abs(a.start - middle) - Math.abs(b.start - middle))[0];
    const start = closest?.start ?? Math.round(middle * 1000) / 1000;
    if (starts.has(start)) break;
    starts.set(start, closest?.lineId ?? starts.get(left.s)!);
  }
  const sorted = [...starts].sort(([a], [b]) => a - b);
  const count = Math.min(10, sorted.length);
  const keys = new Set(
    Array.from({ length: count }, (_, i) =>
      Math.round((i * (sorted.length - 1)) / Math.max(1, count - 1)),
    ),
  );
  return sorted.map(([start, lineId], i) => ({
    start,
    lineId,
    keyframe: keys.has(i),
    cue: t.cues
      .filter((c) => c.time === start)
      .map((c) => c.name)
      .join(", "),
  }));
}
export function validateFrames(s: StyleFrames, t: Timeline, timingId: string) {
  const plan = stylePlan(t);
  return (
    s.timingId === timingId &&
    plan.length === s.boards.length &&
    plan.every((p, i) => {
      const b = s.boards[i]!;
      return p.start === b.start && p.lineId === b.lineId && p.keyframe === b.keyframe;
    })
  );
}

export const animaticFrames = (seconds: number) => Math.max(1, studioFrame(seconds));
export function shotTiming(start: number, end: number, time: number) {
  const first = studioFrame(start);
  const duration = Math.max(1, studioFrame(end) - first);
  const frame = Math.max(0, Math.min(duration - 1, studioFrame(time) - first));
  return {
    duration,
    frame,
    progress: frame / duration,
    iris: Math.min(1, frame / Math.min(duration, studioFrame(studioProfile.irisSeconds))),
  };
}
export function activeBoard(boards: Board[], seconds: number) {
  return Math.max(
    0,
    boards.findLastIndex((b) => b.start <= seconds),
  );
}
