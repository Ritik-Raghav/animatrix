import { z } from "zod";
import { studioFrame, studioProfile } from "./studio";
import type { Timeline } from "./timeline";

/*
 * Step 6, Animation (PLAYBOOK sections 3 and 4). The narration is the master clock: every line
 * plays where the approved timing puts it, after video 4's 0.8 s lead-in, with the 1.2 s title
 * card after the cold open and the end screen after the last line. The video is written and
 * reviewed in three batches (intro and act 1, act 2, act 3 and the outro), a Short in one.
 */

export interface ClockLine {
  /** s01, s02, … as in the script and timeline.json. */
  id: string;
  lineId: string;
  section: string;
  text: string;
  /** Seconds on the video's clock. */
  start: number;
  end: number;
  startF: number;
  endF: number;
  /** Where the line's audio starts in the narration master. */
  sourceStart: number;
  words: { w: string; s: number; e: number }[];
}

export interface VideoClock {
  fps: number;
  lines: ClockLine[];
  /** The title card after the cold open (none when the script has a single section). */
  title: { after: string; startF: number; endF: number } | null;
  /** Named cues from Timing, as frames on the video's clock (no editorial lead). */
  cues: { name: string; line: string; word: string; frame: number }[];
  endScreen: { startF: number; endF: number } | null;
  totalFrames: number;
}

const round = (s: number) => Math.round(s * 1000) / 1000;

export function videoClock(t: Timeline, format: "explainer" | "short"): VideoClock {
  const { leadInSeconds, titleCardSeconds, endScreenSeconds } = studioProfile;
  const first = t.lines[0]!.section;
  const coldOpenEnd = t.lines.findIndex((l) => l.section !== first);
  const hasTitle = format === "explainer" && coldOpenEnd > 0;
  const shift = (i: number) =>
    leadInSeconds + (hasTitle && i >= coldOpenEnd ? titleCardSeconds : 0);
  const lines = t.lines.map((l, i) => {
    const start = round(l.start + shift(i));
    const end = round(start + l.duration);
    return {
      id: l.id,
      lineId: l.lineId,
      section: l.section,
      text: l.text,
      start,
      end,
      startF: studioFrame(start),
      endF: studioFrame(end),
      sourceStart: l.sourceStart,
      words: l.words,
    };
  });
  let title: VideoClock["title"] = null;
  if (hasTitle) {
    const before = lines[coldOpenEnd - 1]!;
    const at = round(t.lines[coldOpenEnd - 1]!.start + t.lines[coldOpenEnd - 1]!.duration);
    const gap = round(t.lines[coldOpenEnd]!.start - at);
    // As video 4: the pause after the hook, then the card, then the next line straight away.
    const startF = studioFrame(before.end + gap);
    title = { after: before.id, startF, endF: startF + studioFrame(titleCardSeconds) };
  }
  const lastEnd = lines.at(-1)!.end;
  const tail = format === "explainer" ? endScreenSeconds : 1;
  const totalFrames = studioFrame(lastEnd + tail);
  const byId = new Map(t.lines.map((l, i) => [l.id, i]));
  const cues = t.cues.map((c) => ({
    name: c.name,
    line: c.line,
    word: c.word,
    frame: studioFrame(c.time + shift(byId.get(c.line) ?? 0)),
  }));
  return {
    fps: studioProfile.fps,
    lines,
    title,
    cues,
    endScreen: format === "explainer" ? { startF: studioFrame(lastEnd), endF: totalFrames } : null,
    totalFrames,
  };
}

export interface BatchRange {
  index: number;
  firstLine: string;
  lastLine: string;
  startF: number;
  /** Inclusive. */
  endF: number;
  sections: string[];
}

/**
 * The review batches: three at section boundaries closest to the thirds of the video (video 4:
 * sections 0–3, 4–7 and 8–11 with the end screen), one for a Short or a video too short to split.
 */
export function animationBatches(clock: VideoClock, format: "explainer" | "short"): BatchRange[] {
  const { lines, totalFrames } = clock;
  const starts = lines.flatMap((l, i) => (i && l.section !== lines[i - 1]!.section ? [i] : []));
  let cuts: number[] = [];
  if (format === "explainer" && starts.length) {
    // The pair of section starts nearest the two thirds together; one cut if there's one start.
    const off = (i: number, third: number) => Math.abs(lines[i]!.startF - totalFrames * third);
    let best = Infinity;
    for (const a of starts) {
      if (starts.length === 1) cuts = [a];
      for (const b of starts) {
        if (b <= a) continue;
        const cost = off(a, 1 / 3) + off(b, 2 / 3);
        if (cost < best) {
          best = cost;
          cuts = [a, b];
        }
      }
    }
  }
  const bounds = [0, ...cuts, lines.length];
  return bounds.slice(0, -1).map((from, index) => {
    const to = bounds[index + 1]! - 1;
    const last = index === bounds.length - 2;
    return {
      index,
      firstLine: lines[from]!.id,
      lastLine: lines[to]!.id,
      startF: index === 0 ? 0 : lines[from]!.startF,
      endF: last ? totalFrames - 1 : lines[to + 1]!.startF - 1,
      sections: [...new Set(lines.slice(from, to + 1).map((l) => l.section))],
    };
  });
}

// ─── The step's artefact ─────────────────────────────────────────────────────

export const issueSchema = z.object({
  from: z.int().nonnegative(),
  to: z.int().nonnegative(),
  issue: z.string().max(300),
});
export type AuditIssue = z.infer<typeof issueSchema>;
const batchSchema = z.object({
  index: z.int().min(0).max(2),
  firstLine: z.string(),
  lastLine: z.string(),
  startF: z.int().nonnegative(),
  endF: z.int().nonnegative(),
  sections: z.array(z.string()).max(60),
  /** pending: not written; review: a preview is ready; changes: the creator asked for changes. */
  review: z.enum(["pending", "review", "changes", "approved"]),
  /** The quarter-size preview with narration, relative to the data folder. */
  preview: z.string().max(300).nullable(),
  /** The layout audit over the batch: every 6th frame, as tools/audit.py. */
  audit: z.array(issueSchema).max(500),
  /** Type errors the writer couldn't clear. A batch with any is never shown as ready. */
  errors: z.array(z.string().max(500)).max(50),
  /** Comments pinned to a frame, sent with the next revision. */
  comments: z
    .array(z.object({ frame: z.int().nonnegative(), text: z.string().trim().min(1).max(1000) }))
    .max(100),
  /** What the writer said it did, for the creator. */
  summary: z.string().max(4000),
  revision: z.int().nonnegative(),
});
export type AnimationBatch = z.infer<typeof batchSchema>;
export const animationSchema = z.object({
  timingId: z.uuid(),
  framesId: z.uuid(),
  fps: z.literal(60),
  totalFrames: z.int().positive(),
  batches: z.array(batchSchema).min(1).max(3),
});
export type Animation = z.infer<typeof animationSchema>;

/** The batch the next run writes: the first one not approved. */
export const nextBatch = (a: Pick<Animation, "batches">) =>
  a.batches.findIndex((b) => b.review !== "approved");

/**
 * A creator's review may change review states and comments, never previews or findings. A batch
 * without a preview stays pending. Approval isn't blocked by findings: they're shown, as
 * script_lint's are, and the creator decides.
 */
export function reviewOnly(before: Animation, after: Animation) {
  const fixed = (b: AnimationBatch) => JSON.stringify({ ...b, review: null, comments: null });
  return (
    before.timingId === after.timingId &&
    before.framesId === after.framesId &&
    before.batches.length === after.batches.length &&
    after.batches.every((b, i) => {
      const was = before.batches[i]!;
      return (
        fixed(b) === fixed(was) &&
        (b.review === was.review || (Boolean(was.preview) && b.review !== "pending"))
      );
    })
  );
}

/** An audit finding (Audit.tsx's wording) as a sentence for the creator. */
export function describeIssue(issue: string) {
  const [, kind = "", a = "", b] =
    /^([A-Z×]+(?: [A-Z]+)?) "([^"]*)"(?: ↔ "([^"]*)")?/.exec(issue) ?? [];
  if (kind === "OFFSCREEN") return `“${a}” sits outside the safe area`;
  if (kind === "PLATE OVERFLOW") return `“${a}” runs past its plate`;
  if (kind === "TEXT×TEXT" && b !== undefined) return `“${a}” overlaps “${b}”`;
  if (kind.startsWith("TEXT×")) return `“${a}” covers the ${kind.slice(5).toLowerCase()}`;
  return issue;
}

export const fmtFrame = (f: number) => {
  const s = f / studioProfile.fps;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
