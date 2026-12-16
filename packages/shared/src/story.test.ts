import { it, expect } from "vitest";
import {
  hookSeconds,
  hooksContentSchema,
  similarHooks,
  hookStyles,
  fitBeats,
  pacing,
  moveBeat,
  splitBeat,
  mergeBeat,
} from "./story";
const sample = {
  question: "Why?",
  visual: "Sun",
  change: "Zoom",
  takeaway: "Scale",
  job: "Set up",
  seconds: 5,
  surprise: true,
};
it("F10-T01: opening length follows workspace pace", () => {
  expect(hookSeconds("one two three four five six seven eight nine ten", 120)).toBe(5);
  const hooks = hookStyles.map((style) => ({ style, opening: style, visual: "Visual" }));
  expect(hooksContentSchema.safeParse({ hooks, wpm: 150 }).success).toBe(true);
  expect(hooksContentSchema.safeParse({ hooks, wpm: 12 }).success).toBe(false);
});
it("F10-T02: rejects near duplicates despite punctuation and casing", () => {
  expect(similarHooks("Can the Sun stop shining?", "Can the sun stop burning?")).toBe(true);
  expect(similarHooks("One star", "Why does fusion work?")).toBe(false);
});
it("F11-T01: gaps include the tail, with 45 seconds allowed", () => {
  expect(pacing([sample, { ...sample, seconds: 45 }, { ...sample, seconds: 46 }]).gaps).toEqual([
    { start: 50, end: 96 },
  ]);
  expect(pacing([{ ...sample, seconds: 46 }, sample]).gaps).toEqual([{ start: 0, end: 46 }]);
});
it("F11-T02: keep exact duration and protect the opening across edits", () => {
  const beats = fitBeats(sample, [sample, { ...sample, seconds: 7 }, sample], 719);
  expect(pacing(beats).total).toBe(719);
  expect(moveBeat(beats, 1, 0)).toEqual(beats);
  expect(mergeBeat(splitBeat(beats, 1), 1)).toEqual(beats);
  expect(pacing(moveBeat(beats, 1, 2)).total).toBe(719);
});
