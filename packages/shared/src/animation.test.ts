import { describe, expect, it } from "vitest";
import {
  animationBatches,
  animationSchema,
  describeIssue,
  nextBatch,
  reviewOnly,
  videoClock,
  type Animation,
} from "./animation";
import type { Timeline } from "./timeline";

/** Lines of 10 s with 0.35 s between lines and 0.9 s between sections. */
function timeline(sections: number[]): Timeline {
  let t = 0,
    n = 0;
  const lines: Timeline["lines"] = [];
  sections.forEach((count, s) => {
    for (let i = 0; i < count; i++) {
      if (n) t += i ? 0.35 : 0.9;
      n++;
      lines.push({
        id: "s" + String(n).padStart(2, "0"),
        lineId: crypto.randomUUID(),
        section: s === 0 ? "Cold open" : `Act ${s}`,
        text: "Light doubles again",
        start: Math.round(t * 1000) / 1000,
        duration: 10,
        sourceStart: Math.round(t * 1000) / 1000,
        words: [
          { w: "Light", s: 0, e: 0.4 },
          { w: "doubles", s: 0.5, e: 1 },
        ],
      });
      t += 10;
    }
  });
  return {
    total: t,
    lines,
    cues: [
      { name: "Fold", lineId: lines[5]!.lineId, index: 1, time: lines[5]!.start + 0.5, word: "doubles", line: "s06" }, // prettier-ignore
    ],
    edits: { buildId: crypto.randomUUID(), lineGap: null, sectionGap: null, holds: {}, nudges: [], cues: [] }, // prettier-ignore
  };
}

describe("Animation clock (F16)", () => {
  it("F16-T09: place the narration after the lead-in, with the title card after the cold open", () => {
    const t = timeline([2, 3, 3]);
    const clock = videoClock(t, "explainer");
    expect(clock.lines[0]!.startF).toBe(48);
    // The hook ends at 20.35 s (+0.8), the card follows the 0.9 s pause and lasts 1.2 s.
    expect(clock.title).toEqual({ after: "s02", startF: 1323, endF: 1395 });
    expect(clock.lines[2]!.startF).toBe(clock.title!.endF);
    // Everything after the card moves by the lead-in and the card, never the words inside a line.
    expect(clock.lines[5]!.start - t.lines[5]!.start).toBeCloseTo(2, 3);
    expect(clock.cues[0]).toMatchObject({ name: "Fold", frame: Math.round((t.cues[0]!.time + 2) * 60) }); // prettier-ignore
    // The 20 s end screen follows the last line.
    expect(clock.endScreen!.endF - clock.endScreen!.startF).toBe(1200);
    expect(clock.totalFrames).toBe(clock.endScreen!.endF);
    const short = videoClock(t, "short");
    expect(short.title).toBeNull();
    expect(short.endScreen).toBeNull();
    expect(short.lines[2]!.start - t.lines[2]!.start).toBeCloseTo(0.8, 3);
  });

  it("F16-T10: split into three batches at section starts nearest the thirds, a Short into one", () => {
    const clock = videoClock(timeline([4, 4, 4, 4, 4, 4]), "explainer");
    const batches = animationBatches(clock, "explainer");
    expect(batches).toHaveLength(3);
    expect(batches.map((b) => [b.firstLine, b.lastLine])).toEqual([
      ["s01", "s08"],
      ["s09", "s16"],
      ["s17", "s24"],
    ]);
    // Contiguous, starting at frame 0 and ending on the end screen's last frame.
    expect(batches[0]!.startF).toBe(0);
    expect(batches[1]!.startF).toBe(batches[0]!.endF + 1);
    expect(batches[2]!.endF).toBe(clock.totalFrames - 1);
    expect(batches[2]!.sections).toEqual(["Act 4", "Act 5"]);
    expect(animationBatches(videoClock(timeline([3, 3]), "explainer"), "explainer")).toHaveLength(2); // prettier-ignore
    expect(animationBatches(clock, "short")).toHaveLength(1);
  });

  it("F16-T11: a review changes only states and comments, and only of written batches", () => {
    const batch = (index: number, preview: string | null) => ({
      index,
      firstLine: "s01",
      lastLine: "s02",
      startF: 0,
      endF: 10,
      sections: [],
      review: preview ? ("review" as const) : ("pending" as const),
      preview,
      audit: [],
      errors: [],
      comments: [],
      summary: "",
      revision: 1,
    });
    const a: Animation = animationSchema.parse({
      timingId: crypto.randomUUID(),
      framesId: crypto.randomUUID(),
      fps: 60,
      totalFrames: 11,
      batches: [batch(0, "animation/p/b1.mp4"), batch(1, null)],
    });
    expect(nextBatch(a)).toBe(0);
    const approved = structuredClone(a);
    approved.batches[0]!.review = "approved";
    approved.batches[0]!.comments = [{ frame: 4, text: "Hold the ball longer." }];
    expect(reviewOnly(a, approved)).toBe(true);
    expect(nextBatch(approved)).toBe(1);
    const early = structuredClone(a);
    early.batches[1]!.review = "approved";
    expect(reviewOnly(a, early)).toBe(false);
    const swapped = structuredClone(a);
    swapped.batches[0]!.preview = "elsewhere.mp4";
    expect(reviewOnly(a, swapped)).toBe(false);
  });
});

it("F16-T02: audit findings read as sentences", () => {
  expect(describeIssue('TEXT×TEXT "15 MILLION °C" ↔ "CORE"')).toBe(
    "“15 MILLION °C” overlaps “CORE”",
  );
  expect(describeIssue('OFFSCREEN "SEEN"')).toBe("“SEEN” sits outside the safe area");
  expect(describeIssue('TEXT×EYE "LENS"')).toBe("“LENS” covers the eye");
  expect(describeIssue('PLATE OVERFLOW "99.9 %"')).toBe("“99.9 %” runs past its plate");
});
