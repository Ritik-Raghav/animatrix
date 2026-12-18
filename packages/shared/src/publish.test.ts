import { describe, it, expect } from "vitest";
import { captions, chapterList, descriptionProblem } from "./publish";
describe("Publishing kit", () => {
  it("F20-T01: start at zero and omit short sections including a short tail", () => {
    const starts = [1, 5, 10.1, 20, 23].map((start) => ({ start }));
    const options = starts.map((_, i) => ({ line: i + 1, label: "Beat " + i }));
    expect(chapterList(starts, 30, options).map((c) => c.at)).toEqual([0, 10, 20]);
    expect(chapterList(starts, 29, options)).toEqual([]);
  });
  it("F20-T02: wrap captions without orphaning a numeral and order both formats", () => {
    const text =
      "As we move away we can see almost two million stars in the sky. Now imagine the size of the universe.";
    const lines = [1, 6].map((start) => ({
      text,
      start,
      duration: 4,
      sourceStart: start,
      lineId: "x",
      section: "Intro",
      id: "s",
      words: [{ w: "As", s: 0.1, e: 3.8 }],
    }));
    const { srt, vtt, cues } = captions({ lines }, [{ spoken: "two", display: "2" }]);
    expect(srt).toContain("1\n00:00:01,100 --> ");
    expect(vtt).toContain("WEBVTT\n\n00:00:01.100 --> ");
    expect(srt).toContain("2 million");
    for (const [i, c] of cues.entries()) {
      expect(c.start).toBeGreaterThanOrEqual(cues[i - 1]?.end ?? 0);
      expect(c.end).toBeGreaterThan(c.start);
      expect(c.text.split("\n").length).toBeLessThanOrEqual(2);
      expect(c.text.split("\n").every((r) => r.length <= 42)).toBe(true);
    }
  });
  it("F20-T02: short tails keep enough of the phrase to read at speaking speed", () => {
    const text =
      "You can see through glass because its electrons usually cannot absorb the light you see.";
    const words = text.split(" ").map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 }));
    const { cues } = captions(
      {
        lines: [
          {
            text,
            start: 0,
            duration: 4.7,
            sourceStart: 0,
            lineId: "x",
            section: "Intro",
            id: "s",
            words,
          },
        ],
      },
      [],
    );
    expect(cues).toHaveLength(2);
    expect(cues.every((c) => c.end - c.start >= 1000)).toBe(true);
    expect(cues[1]!.start % 300).toBe(0);
  });
  it("F20-T03: enforce channel description rules without matching ordinary words", () => {
    for (const bad of ["AI-generated", "Sources:\nLink", "<tag>"])
      expect(descriptionProblem(bad)).toBe(true);
    expect(descriptionProblem("How does air move?")).toBe(false);
  });
});
