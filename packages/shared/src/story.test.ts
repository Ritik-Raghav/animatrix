import { it, expect } from "vitest";
import {
  beatsContentSchema,
  hooksContentSchema,
  lintHook,
  mergeBeat,
  moveBeat,
  openingBeats,
  opensWithHook,
  pacing,
  splitBeat,
  type Beat,
  type Hook,
} from "./story";

// Hook A of video 4 (hooks.md), which passed script_lint.
const hookA: Hook = {
  type: "paradox",
  promise: "You've never seen the present.",
  lines: [
    {
      text: "Everything you're seeing right now has already happened.",
      visual: "A ball is tossed across a lamplit room; its ghost trails behind it.",
      jobs: ["surprise"],
    },
    {
      text: "Your brain shows you the world a fraction of a second late, then edits the evidence so you never notice.",
      visual: "Freeze. A film strip slides out of the viewer's head and one frame is snipped out.",
      jobs: ["surprise", "stakes"],
    },
    {
      text: "But if you're always behind, how does anyone ever catch a ball?",
      visual: "The hand closes on the real ball while its ghost is still in the air.",
      jobs: ["question"],
    },
    {
      text: "Let's follow one flash of light into your eye, and find out what you're really looking at.",
      visual: "The camera rides one ray into the eye, then the flash-forward, then the title card.",
      jobs: ["promise"],
    },
  ],
  why: "The title, word for word, in the first sentence.",
  risk: "The most conventional of the five.",
};
const beat: Beat = {
  act: "The fast part",
  question: "How long does the light take?",
  visual: "A bead of light leaves a phone pixel",
  change: "It hits the eye in one flash",
  takeaway: "The light part is basically instant.",
  jobs: ["answer"],
  seconds: 10,
  onScreen: "",
  hero: false,
};

it("F10-T01: a hook is a whole cold open, checked by script_lint like the script", () => {
  const { findings, firstSurprise, end } = lintHook(hookA, 152, "explainer");
  expect(findings.filter((f) => f.severity === "error")).toEqual([]);
  expect(firstSurprise).toBe(0);
  expect(end).toBeGreaterThan(15);
  expect(end).toBeLessThan(30);
  const late = { ...hookA, lines: [{ ...hookA.lines[2]!, jobs: ["question" as const] }, ...hookA.lines] }; // prettier-ignore
  const codes = lintHook({ ...late, lines: [late.lines[0]!, late.lines[0]!, ...hookA.lines] }, 152, "explainer").findings.map((f) => f.code); // prettier-ignore
  expect(codes).toContain("HOOK-LATE");
});

it("F10-T02: hooks and beats saved before the full cold opens still read", () => {
  const old = hooksContentSchema.parse({
    hooks: [{ style: "question", opening: "Why is the sky dark?", visual: "Night sky" }],
    wpm: 150,
  });
  expect(old.hooks[0]!.lines).toEqual([
    { text: "Why is the sky dark?", visual: "Night sky", jobs: ["surprise"] },
  ]);
  const sheet = beatsContentSchema.parse({
    beats: [
      { ...beat, jobs: undefined, act: undefined, job: "Cold open", surprise: true },
      { ...beat, jobs: undefined, act: undefined, job: "Raise the stakes", surprise: false },
    ],
  });
  expect(sheet.beats.map((b) => b.jobs)).toEqual([["surprise"], ["stakes"]]);
  expect(sheet.visualLanguage).toEqual([]);
});

it("F11-T01: surprise gaps follow script_lint: over 45 s warns, over 60 s is an error", () => {
  const s = (seconds: number, surprise = true): Beat => ({ ...beat, seconds, jobs: surprise ? ["surprise"] : ["answer"] }); // prettier-ignore
  expect(pacing([s(5), s(60, false), s(10)]).gaps).toEqual([
    { start: 0, end: 65, severity: "error" },
  ]);
  expect(pacing([s(46), s(5)]).gaps).toEqual([{ start: 0, end: 46, severity: "warning" }]);
  expect(pacing([s(10), s(30)]).gaps).toEqual([]);
});

it("F11-T02: the hook's lines open the sheet and stay fixed through edits", () => {
  const opening = openingBeats(hookA, 152);
  expect(opening).toHaveLength(4);
  expect(opening.map((b) => b.line)).toEqual(hookA.lines.map((l) => l.text));
  const beats = [...opening, beat, { ...beat, seconds: 7 }, beat];
  expect(opensWithHook(beats, hookA)).toBe(true);
  expect(moveBeat(beats, 4, 0)).toBe(beats);
  expect(moveBeat(beats, 1, 5)).toBe(beats);
  expect(splitBeat(beats, 2)).toBe(beats);
  expect(mergeBeat(splitBeat(beats, 4), 4)).toEqual(beats);
  expect(pacing(moveBeat(beats, 4, 5)).total).toBe(pacing(beats).total);
  expect(opensWithHook(beats.slice(1), hookA)).toBe(false);
});
