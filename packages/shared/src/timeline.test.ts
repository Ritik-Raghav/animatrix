import { describe, it, expect } from "vitest";
import { at, makeTimeline, timingDefaults, timelineSchema } from "./timeline";
const lineId = crypto.randomUUID();
const audio = {
  buildId: crypto.randomUUID(),
  duration: 2.35,
  lines: [
    {
      id: crypto.randomUUID(),
      start: 0,
      duration: 1,
      warnings: [],
      words: [{ w: "It", s: 0, e: 0.3 }],
    },
    {
      id: lineId,
      start: 1.35,
      duration: 1,
      warnings: [],
      words: [
        { w: "doubles", s: 0.15, e: 0.4 },
        { w: "again", s: 0.4, e: 0.8 },
      ],
    },
  ],
};
const edits = { ...timingDefaults(audio), cues: [{ name: "Reveal", lineId, index: 0 }] };
const original = makeTimeline(audio, null, edits);
describe("Word timing", () => {
  it("F14-T01: reject overlapping, reversed and out-of-line words", () => {
    for (const [s, e] of [
      [0.3, 0.8],
      [0.6, 0.5],
      [0.5, 1.1],
    ] as const) {
      const bad = structuredClone(original);
      bad.lines[1]!.words[1] = { w: "again", s, e };
      expect(timelineSchema.safeParse(bad).success).toBe(false);
    }
  });
  it("F14-T02: resolve word frames at either rate and identify missing words", () => {
    expect(at(original, "s02", "doubles", 30)).toBe(45);
    expect(at(original, "s02", "doubles", 60)).toBe(90);
    expect(() => at(original, "s02", "missing", 60)).toThrow("s02:missing");
  });
  it("F14-T03: preserve measured boundaries to the millisecond", () => {
    for (const [i, line] of audio.lines.entries()) {
      for (const [j, w] of line.words.entries()) {
        const timed = original.lines[i]!;
        expect(Math.abs(timed.start + timed.words[j]!.s - line.start - w.s)).toBeLessThan(0.001);
        expect(Math.abs(timed.start + timed.words[j]!.e - line.start - w.e)).toBeLessThan(0.001);
      }
    }
  });
  it("F14-T04: keep manual boundaries on untouched takes only", () => {
    const track = {
      lineIds: [lineId],
      replacement: false,
      selected: crypto.randomUUID(),
      takes: [],
    };
    const source = { ...audio, tracks: [track] };
    const timed = makeTimeline(source, null, {
      ...edits,
      nudges: [{ lineId, index: 0, s: 0.08, e: 0.4 }],
    });
    const next = { ...source, buildId: crypto.randomUUID() };
    expect(timingDefaults(next, timed).nudges).toEqual(timed.edits.nudges);
    next.tracks = [{ ...track, selected: crypto.randomUUID() }];
    expect(timingDefaults(next, timed).nudges).toEqual([]);
  });
  it("F14-T04: move cues with gaps, holds and replacement clips", () => {
    const timed = makeTimeline(audio, null, {
      ...edits,
      lineGap: 0.6,
      holds: { [audio.lines[0]!.id]: 0.2 },
      nudges: [{ lineId, index: 0, s: 0.1, e: 0.4 }],
    });
    expect(timed.cues[0]?.time).toBe(1.9);
    expect(timed.total).toBe(2.8);
    const next = structuredClone(audio);
    next.buildId = crypto.randomUUID();
    next.lines[0]!.duration += 1;
    next.lines[1]!.start += 1;
    next.duration += 1;
    const revised = makeTimeline(next, null, timingDefaults(next, timed));
    expect(revised.cues[0]?.time).toBe(2.95);
    expect(revised.edits.nudges).toEqual([]);
  });
});
