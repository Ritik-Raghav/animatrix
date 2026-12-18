import { describe, expect, it } from "vitest";
import { studioFrame } from "./studio";
import {
  clipBatch,
  clipClock,
  clipLines,
  clipTitle,
  createClipBodySchema,
  wordsPerMinute,
} from "./clip";

const SCRIPT = `Stars shine because they are hot. Their cores fuse hydrogen!

And the light takes thousands of years to escape.`;

describe("standalone animation (Animation section)", () => {
  it("splits the script into sentences, paragraphs first", () => {
    expect(clipLines(SCRIPT)).toEqual([
      "Stars shine because they are hot.",
      "Their cores fuse hydrogen!",
      "And the light takes thousands of years to escape.",
    ]);
    expect(clipLines("  \n ")).toEqual([]);
  });

  it("spreads the lines over the chosen length by their word counts", () => {
    const clock = clipClock(SCRIPT, 20);
    expect(clock.totalFrames).toBe(studioFrame(20));
    expect(clock.title).toBeNull();
    expect(clock.endScreen).toBeNull();
    expect(clock.lines.map((l) => l.id)).toEqual(["s01", "s02", "s03"]);
    const [a, b, c] = clock.lines;
    expect(a!.start).toBe(0.5);
    expect(c!.end).toBeCloseTo(19.5, 2);
    // In order, with a breath between them, and longer sentences get more time.
    expect(b!.start).toBeGreaterThan(a!.end);
    expect(c!.start).toBeGreaterThan(b!.end);
    expect(c!.end - c!.start).toBeGreaterThan(b!.end - b!.start);
  });

  it("times every word inside its line so W() finds it", () => {
    for (const line of clipClock(SCRIPT, 12).lines) {
      expect(line.words.map((w) => w.w).join(" ")).toBe(line.text);
      let last = 0;
      for (const w of line.words) {
        expect(w.s).toBeGreaterThanOrEqual(last);
        expect(w.e).toBeGreaterThan(w.s);
        last = w.e;
      }
      expect(last).toBeLessThanOrEqual(line.end - line.start + 0.001);
    }
  });

  it("animates the whole clip as one batch", () => {
    const clock = clipClock(SCRIPT, 10);
    expect(clipBatch(clock)).toEqual({
      index: 0,
      firstLine: "s01",
      lastLine: "s03",
      startF: 0,
      endF: clock.totalFrames - 1,
      sections: ["clip"],
    });
  });

  it("titles the clip from its first sentence and reports the reading pace", () => {
    expect(clipTitle(SCRIPT)).toBe("Stars shine because they are hot");
    expect(clipTitle("")).toBe("Untitled animation");
    expect(wordsPerMinute("one two three four five six seven eight nine ten", 11)).toBe(60);
  });

  it("accepts 5 seconds to 5 minutes and a script", () => {
    const ok = { script: "Hi.", seconds: 30, format: "short" };
    expect(createClipBodySchema.safeParse(ok).success).toBe(true);
    expect(createClipBodySchema.safeParse({ ...ok, seconds: 4 }).success).toBe(false);
    expect(createClipBodySchema.safeParse({ ...ok, seconds: 301 }).success).toBe(false);
    expect(createClipBodySchema.safeParse({ ...ok, script: "  " }).success).toBe(false);
  });
});
