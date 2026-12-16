import { z } from "zod";
export const hookStyles = [
  "question",
  "impossible fact",
  "you scenario",
  "demonstration",
  "countdown",
] as const;
const line = z.string().trim().min(1).max(400);
export const hookSchema = z.object({ style: z.enum(hookStyles), opening: line, visual: line });
export type Hook = z.infer<typeof hookSchema>;
export function hookSeconds(opening: string, wpm: number) {
  return (opening.trim().split(/\s+/).length * 60) / wpm;
}
export function similarHooks(a: string, b: string) {
  const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const left = words(a),
    right = words(b);
  const common = [...left].filter((w) => right.has(w)).length;
  return (2 * common) / Math.max(1, left.size + right.size) >= 0.8;
}
export const hookDraftSchema = z.object({ hooks: z.array(hookSchema) });
export const hooksContentSchema = hookDraftSchema
  .extend({ wpm: z.number().positive().max(500) })
  .refine(
    ({ hooks, wpm }) =>
      hooks.length === 5 &&
      new Set(hooks.map((h) => h.style)).size === 5 &&
      hooks.every(
        (h, i) =>
          hookSeconds(h.opening, wpm) <= 5 &&
          !hooks.slice(0, i).some((prev) => similarHooks(h.opening, prev.opening)),
      ),
    "Use five distinct styles and land every opening within five seconds.",
  );
export type HooksContent = z.infer<typeof hooksContentSchema>;

const detail = z.string().trim().min(1).max(1500);
const beatSchema = z.object({
  question: detail,
  visual: detail,
  change: detail,
  takeaway: detail,
  job: detail,
  seconds: z.int().positive().max(840),
  surprise: z.boolean(),
});
export type Beat = z.infer<typeof beatSchema>;
export const beatDraftSchema = z.object({ beats: z.array(beatSchema) });
export const beatsContentSchema = z.object({ beats: z.array(beatSchema).min(2).max(100) });
export type BeatsContent = z.infer<typeof beatsContentSchema>;
export function openingBeat(hook: Hook, wpm: number): Beat {
  return {
    question: hook.opening,
    visual: hook.visual,
    change: hook.visual,
    takeaway: hook.opening,
    job: "Cold open",
    seconds: Math.ceil(hookSeconds(hook.opening, wpm)),
    surprise: true,
  };
}
// Keep the opening fixed. Distribute the outline's remaining seconds by relative beat length.
export function fitBeats(first: Beat, body: Beat[], target: number) {
  const free = target - first.seconds - body.length;
  if (!body.length || free < 0 || body.length >= 100)
    throw Error("The beat count doesn't fit the outline.");
  const weight = body.reduce((n, b) => n + b.seconds, 0);
  let used = 0,
    elapsed = 0;
  return [
    first,
    ...body.map((b) => {
      used += b.seconds;
      const end = Math.round((used * free) / weight);
      const seconds = 1 + end - elapsed;
      elapsed = end;
      return { ...b, seconds };
    }),
  ];
}
export function pacing(beats: Beat[]) {
  let total = 0,
    last = 0;
  const gaps: { start: number; end: number }[] = [];
  const starts = beats.map((b) => {
    const start = total;
    if (b.surprise) {
      if (start - last > 45) gaps.push({ start: last, end: start });
      last = start;
    }
    total += b.seconds;
    return start;
  });
  if (total - last > 45) gaps.push({ start: last, end: total });
  return { starts, gaps, total };
}
export function moveBeat(beats: Beat[], from: number, to: number) {
  if (from < 1 || from >= beats.length || to < 1 || to >= beats.length || from === to) return beats;
  const updated = beats.slice();
  updated.splice(to, 0, ...updated.splice(from, 1));
  return updated;
}
export function splitBeat(beats: Beat[], i: number) {
  const b = beats[i];
  if (!b || i < 1 || b.seconds < 2 || beats.length >= 100) return beats;
  const updated = beats.slice();
  updated.splice(
    i,
    1,
    { ...b, seconds: Math.ceil(b.seconds / 2) },
    { ...b, seconds: Math.floor(b.seconds / 2), surprise: false },
  );
  return updated;
}
export function mergeBeat(beats: Beat[], i: number) {
  const a = beats[i],
    b = beats[i + 1];
  if (!a || !b || i < 1) return beats;
  const combined = (k: "question" | "visual" | "change" | "takeaway" | "job") =>
    a[k] === b[k] ? a[k] : a[k] + " " + b[k];
  const updated = beats.slice();
  updated.splice(i, 2, {
    question: combined("question"),
    visual: combined("visual"),
    change: combined("change"),
    takeaway: combined("takeaway"),
    job: combined("job"),
    seconds: a.seconds + b.seconds,
    surprise: a.surprise || b.surprise,
  });
  return updated;
}
