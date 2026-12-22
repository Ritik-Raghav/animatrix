import { GENRE_IDS, TONE_IDS } from "@animatrix/shared";
import { describe, expect, it } from "vitest";
import { SCIENCE, type PromptDirection } from "./direction";
import {
  animatorPrompt,
  artPrompt,
  clipAnimatorPrompt,
  shotsPrompt,
  soundPrompt,
} from "./pictures";
import { pitchesPrompt } from "./pitches";
import { publishPrompt } from "./publish";
import { researchPrompt, researchSearchPrompt } from "./research";
import { scriptPrompt, scriptRevisionPrompt } from "./script";
import { beatsPrompt, hooksPrompt } from "./story";

const settings = { spellingVariant: "british", wordsPerMinute: 152 } as const;
const all = (d: PromptDirection) => ({
  pitches: pitchesPrompt({ ...d, topic: "x", count: 3 }).system!,
  search: researchSearchPrompt(d),
  research: researchPrompt(d, [240, 420]),
  hooks: hooksPrompt(d),
  beats: beatsPrompt(d, { cold: 4, target: 300 }),
  script: scriptPrompt(d, settings, { cold: 4, beats: 30, words: 700 }),
  revision: scriptRevisionPrompt(d, settings, 4),
  art: artPrompt(d),
  shots: shotsPrompt(d),
  animator: animatorPrompt(d),
  clip: clipAnimatorPrompt(d),
  sound: soundPrompt(d),
  publish: publishPrompt(d, "british", false),
});

describe("prompts for every kind of video (F08)", () => {
  it.each(GENRE_IDS.filter((g) => g !== "science"))(
    "%s: every step is complete and never says it is science",
    (genre) => {
      for (const [step, text] of Object.entries(all({ ...SCIENCE, genre }))) {
        expect(text, step).not.toMatch(/undefined|\[object|scien/i);
        expect(text.length, step).toBeGreaterThan(60);
      }
    },
  );

  it("only the genre's own craft rules change: the studio's bar holds for all of them", () => {
    for (const genre of GENRE_IDS) {
      const p = all({ ...SCIENCE, genre });
      expect(p.script).toContain("Sentences under 20 words");
      expect(p.script).toContain("The narration never describes what is on screen");
      expect(p.animator).toContain("Kurzgesagt-calibre art");
    }
  });

  it("a tone is added after the genre's words, in the step's own medium", () => {
    const plain = all({ ...SCIENCE, genre: "technology" });
    const horror = all({ ...SCIENCE, genre: "technology", tone: "horror" });
    for (const step of ["script", "hooks", "animator", "sound"] as const)
      expect(horror[step].startsWith(plain[step]), step).toBe(true);
    expect(horror.script).toContain("Every claim stays true");
    expect(horror.animator).toContain("no whole-frame flicker");
    expect(horror.sound).toContain("Never a screamer");
    // Search is for sources, not for a mood.
    expect(horror.search).toBe(plain.search);
    for (const tone of TONE_IDS)
      expect(all({ ...SCIENCE, tone }).script).not.toContain("undefined");
  });

  it("F02-T09: every step gets the channel's audience and house rules", () => {
    const d = { ...SCIENCE, audience: "New cooks", houseRules: ["Never name a brand."] };
    for (const [step, text] of Object.entries(all(d)))
      if (step !== "search") {
        expect(text, step).toContain("The audience: New cooks");
        expect(text, step).toContain("- Never name a brand.");
      }
  });

  it("covers get stars for science and a plain ground for the rest", () => {
    expect(publishPrompt(SCIENCE, "british", false)).toContain("stars are added");
    expect(publishPrompt({ ...SCIENCE, genre: "business" }, "british", false)).not.toContain("stars"); // prettier-ignore
  });
});
