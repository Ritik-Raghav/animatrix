import { z } from "zod";
import type { Narration } from "./narration";
import { scriptContentSchema } from "./script";

const seconds = z.number().nonnegative();
const word = z.object({ w: z.string().min(1), s: seconds, e: seconds });
const address = z.object({ lineId: z.uuid(), index: z.int().nonnegative() });
const cue = address.extend({ name: z.string().trim().min(1).max(80) });
export const timingEditsSchema = z.object({
  buildId: z.uuid(),
  lineGap: seconds.max(10).nullable().default(null),
  sectionGap: seconds.max(10).nullable().default(null),
  holds: z.record(z.uuid(), seconds.max(30)).default({}),
  nudges: z.array(address.extend({ s: seconds, e: seconds })).default([]),
  cues: z.array(cue).max(2000).default([]),
});
export type TimingEdits = z.infer<typeof timingEditsSchema>;
const ms = (s: number) => Math.round(s * 1000) / 1000;
const lineSchema = z
  .object({
    id: z.string(),
    lineId: z.uuid(),
    takeId: z.uuid().optional(),
    section: z.string(),
    text: z.string(),
    start: seconds,
    duration: z.number().positive(),
    sourceStart: seconds,
    words: z.array(word),
  })
  .refine(
    (l) =>
      l.words.every((w, i) => w.s >= (l.words[i - 1]?.e ?? 0) && w.e > w.s && w.e <= l.duration),
    "Words must be ordered and inside the line.",
  );
export const timelineSchema = z
  .object({
    total: seconds,
    lines: z.array(lineSchema).min(1),
    edits: timingEditsSchema,
    cues: z.array(cue.extend({ time: seconds, word: z.string(), line: z.string() })),
  })
  .refine(
    (t) =>
      t.lines.every((l, i) => {
        const last = t.lines[i - 1];
        return (
          (!last || ms(last.start + last.duration) <= l.start) &&
          ms(l.start + l.duration) <= t.total
        );
      }),
    "Lines cannot overlap or extend beyond the end.",
  );
export type Timeline = z.infer<typeof timelineSchema>;
type Source = Pick<Narration, "buildId" | "lines" | "duration"> &
  Partial<Pick<Narration, "tracks">>;
function takeFor(audio: Source, id: string) {
  const tracks = audio.tracks ?? [];
  return (
    tracks.find((t) => t.replacement && t.lineIds.includes(id)) ??
    tracks.find((t) => t.lineIds.includes(id))
  )?.selected;
}

export function timingDefaults(audio: Source, previous?: Timeline): TimingEdits {
  const edits = timingEditsSchema.parse({ buildId: audio.buildId });
  if (!previous) return edits;
  if (previous.edits.buildId === audio.buildId) return previous.edits;
  const ids = new Map(audio.lines.map((l) => [l.id, l]));
  // A replacement gets new word lengths. Keep nudges only on unchanged takes.
  return {
    ...edits,
    lineGap: previous.edits.lineGap,
    sectionGap: previous.edits.sectionGap,
    nudges: previous.edits.nudges.filter((n) => {
      const old = previous.lines.find((l) => l.lineId === n.lineId);
      return (
        old?.takeId &&
        old.takeId === takeFor(audio, n.lineId) &&
        old.duration === ms(ids.get(n.lineId)?.duration ?? 0) &&
        old.words[n.index]?.w === ids.get(n.lineId)?.words[n.index]?.w
      );
    }),
    holds: Object.fromEntries(Object.entries(previous.edits.holds).filter(([id]) => ids.has(id))),
    cues: previous.cues
      .filter((c) => ids.get(c.lineId)?.words[c.index]?.w === c.word)
      .map(({ name, lineId, index }) => ({ name, lineId, index })),
  };
}

export function makeTimeline(audio: Source, script: unknown, edits: TimingEdits): Timeline {
  if (edits.buildId !== audio.buildId) throw new Error("This timing belongs to another recording.");
  const source = scriptContentSchema.safeParse(script).data;
  const metadata = new Map(source?.lines.map((l) => [l.id, l]));
  const overrides = new Map(edits.nudges.map((n) => [n.lineId + ":" + n.index, n]));
  const holds = new Set(Object.keys(edits.holds));
  let end = 0,
    section = "";
  const lines = audio.lines.map((l, i) => {
    const info = metadata.get(l.id);
    const prev = audio.lines[i - 1];
    const gap = section === (info?.section ?? "") ? edits.lineGap : edits.sectionGap;
    const start = prev
      ? ms(end + (gap ?? Math.max(0, ms(l.start - prev.start - prev.duration))))
      : ms(l.start);
    section = info?.section ?? "";
    const duration = ms(l.duration);
    end = ms(start + duration + (edits.holds[l.id] ?? 0));
    holds.delete(l.id);
    const words = l.words.map((w, index) => {
      const key = l.id + ":" + index;
      const change = overrides.get(key);
      overrides.delete(key);
      return {
        w: w.w,
        s: ms(change?.s ?? w.s),
        e: change ? ms(change.e) : Math.min(duration, ms(w.e)),
      };
    });
    return {
      id: "s" + String(i + 1).padStart(2, "0"),
      lineId: l.id,
      takeId: takeFor(audio, l.id),
      text: info?.text ?? words.map((w) => w.w).join(" "),
      section,
      start,
      sourceStart: l.start,
      duration,
      words,
    };
  });
  if (overrides.size || holds.size) throw new Error("Unknown line or word.");
  const names = new Set<string>();
  const cues = edits.cues
    .map((c) => {
      const line = lines.find((l) => l.lineId === c.lineId);
      const anchor = line?.words[c.index];
      if (!line || !anchor) throw new Error("Unknown cue word.");
      if (names.has(c.name)) throw new Error("Choose a unique cue name.");
      names.add(c.name);
      return { ...c, line: line.id, word: anchor.w, time: ms(line.start + anchor.s) };
    })
    .sort((a, b) => a.time - b.time);
  const last = audio.lines.at(-1)!;
  const total = ms(end + Math.max(0, audio.duration - last.start - last.duration));
  return timelineSchema.parse({ total, lines, cues, edits });
}

export function at(t: Timeline, lineId: string, token: string, fps: 30 | 60, occurrence = 1) {
  const l = t.lines.find((l) => l.id === lineId || l.lineId === lineId);
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const w = l?.words.filter((w) => clean(w.w) === clean(token))[occurrence - 1];
  if (!l || !w)
    throw new Error("Unknown word " + lineId + ":" + token + " (occurrence " + occurrence + ")");
  return Math.round(ms(l.start + w.s) * fps);
}
