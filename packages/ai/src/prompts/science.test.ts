import { describe, expect, it } from "vitest";
import golden from "./golden/science.json";
import { SCIENCE, withDirection } from "./direction";
import { pitchesPrompt } from "./pitches";
import { animatorPrompt, artPrompt, shotsPrompt, soundPrompt } from "./pictures";
import { researchPrompt, researchSearchPrompt } from "./research";
import { scriptPrompt, scriptRevisionPrompt, writingRules } from "./script";
import { beatsPrompt, hooksPrompt } from "./story";

/*
 * The studio's science videos were made with these prompts. They were captured from the code as
 * it was before genres existed, so a curious science explainer still reads exactly the same words.
 */
const short = { ...SCIENCE, format: "short" as const };
const settings = { spellingVariant: "british" as const, wordsPerMinute: 152 };

describe("the science preset is the studio's original, word for word", () => {
  it.each([
    ["pitches", pitchesPrompt({ topic: "x", format: "explainer", count: 3 }).system, golden.pitchesSystem],
    ["the web search", researchSearchPrompt(SCIENCE), golden.researchSearch],
    ["research", researchPrompt(SCIENCE, [600, 840]), golden.researchExplainer],
    ["research for a Short", researchPrompt(short, [30, 60]), golden.researchShort],
    ["the writing rules", writingRules(SCIENCE), golden.rules],
    ["the writing rules for a Short", writingRules(short), golden.rules],
    ["the hook lab", hooksPrompt(SCIENCE), golden.hooks],
    ["the beat sheet", beatsPrompt(SCIENCE, { cold: 4, target: 700 }), golden.beats],
    ["the script", scriptPrompt(SCIENCE, settings, { cold: 4, beats: 60, words: 1824 }), golden.scriptDraft],
    ["a script revision", scriptRevisionPrompt(SCIENCE, settings, 4), golden.scriptRevise],
    ["the model sheet", artPrompt(SCIENCE), golden.art],
    ["the boards", shotsPrompt(SCIENCE), golden.shots],
    ["the animator", animatorPrompt(SCIENCE), golden.animator],
    ["the sound designer", soundPrompt(SCIENCE), golden.sound],
  ])("%s", (_name, now, before) => {
    expect(now).toBe(before);
  }); // prettier-ignore

  it("adds nothing without a tone, an audience or house rules", () => {
    expect(withDirection("x", SCIENCE)).toBe("x");
    expect(withDirection("x", { ...SCIENCE, audience: " ", houseRules: [] })).toBe("x");
  });
});
