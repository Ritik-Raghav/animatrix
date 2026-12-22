import { describe, expect, it } from "vitest";
import { animationBatches, videoClock } from "./animation";
import { pitchProblems } from "./artefacts";
import { channelProfile, updateChannelBodySchema } from "./channel";
import { GENRE_IDS, GENRES, TONE_IDS, TONES, videoSpec } from "./direction";
import { SCIENCE_RULES } from "./lint-rules";
import { projectBriefSchema } from "./projects";
import { descriptionProblem, isAboutAi } from "./publish";
import { hasMaterial, researchInputSchema } from "./research";
import { scriptRange, scriptSettings, type ScriptContent } from "./script";
import { lintScript } from "./script-lint";
import { hookDraftFor, hookLabel, pacing, type Beat } from "./story";
import type { Timeline } from "./timeline";

const line = (text: string, job: string, section = "Cold open") => ({
  id: crypto.randomUUID(),
  section,
  text,
  visual: "A large, clear picture of the thing being talked about, moving slowly.",
  job,
  facts: [],
  opens: "",
  closes: "",
  surprise: job.includes("surprise"),
  transition: false,
});
const script = (lines: ReturnType<typeof line>[]) =>
  ({ promise: "A clear promise.", lines, notes: [] }) as unknown as ScriptContent;
const codes = (content: ScriptContent, genre: (typeof GENRE_IDS)[number]) =>
  lintScript(content, {
    settings: scriptSettings({}),
    format: "explainer",
    rules: GENRES[genre].lint,
    checkLength: false,
  }).map((f) => f.code);

describe("what kind of video it is (F06, F08)", () => {
  it("F06-T08: a brief saved before genres reads as the studio's science explainer", () => {
    expect(projectBriefSchema.parse({ topic: "Why is the sky dark?" })).toMatchObject({
      genre: "science",
      tone: "curious",
      length: "full",
      format: "explainer",
    });
    expect(videoSpec("explainer")).toBe(videoSpec({ format: "explainer", length: "full" }));
    expect(videoSpec("explainer")).toMatchObject({ range: [600, 840], endScreen: 20, stops: [5, 9] }); // prettier-ignore
    expect(videoSpec({ format: "short", length: "mid" })).toBe(videoSpec("short"));
  });

  it("every genre and tone is complete, with five different hooks", () => {
    for (const id of GENRE_IDS) {
      const g = GENRES[id];
      expect(new Set(g.hooks.map((h) => h.type)).size, id).toBe(5);
      expect(g.label && g.description && g.example, id).toBeTruthy();
      expect(hookLabel(g.hooks[0]!.type, id)).toBe(g.hooks[0]!.label);
    }
    for (const id of TONE_IDS) expect(TONES[id].description, id).toBeTruthy();
    const story = hookDraftFor("story");
    const hook = { type: "in trouble", promise: "", lines: [], why: "", risk: "" };
    expect(story.shape.hooks.element.shape.type.safeParse(hook.type).success).toBe(true);
    expect(story.shape.hooks.element.shape.type.safeParse("paradox").success).toBe(false);
  });

  it("F12-T09: the checks follow the genre, and science keeps the studio's rules", () => {
    expect(GENRES.science.lint).toBe(SCIENCE_RULES);
    const history = script([
      line("In nineteen fourteen, you are standing on a street in Sarajevo.", "stakes"),
      line("A driver takes a wrong turn.", "surprise"),
    ]);
    expect(codes(history, "science")).toContain("YEAR-OPENER");
    expect(codes(history, "howto")).not.toContain("YEAR-OPENER");
    const howto = script([
      line("Here is a knife that slides through a tomato.", "promise"),
      line("You need one stone and ten minutes.", "answer"),
    ]);
    expect(codes(howto, "science")).toContain("NO-SURPRISES");
    expect(codes(howto, "howto")).not.toContain("NO-CLAIM");
    expect(codes(script([line("A long warm-up.", "answer")]), "business")).toContain("NO-CLAIM");
  });

  it("F11-T04: a genre without a rhythm of surprises has no gaps", () => {
    const beat = { jobs: ["answer"], seconds: 200 } as Pick<Beat, "jobs" | "seconds">;
    expect(pacing([beat, beat]).gaps).toHaveLength(1);
    expect(pacing([beat, beat], GENRES.howto.lint).gaps).toEqual([]);
  });

  it("the length sets the stops, the range, the end screen and the batches", () => {
    const brief = { format: "explainer", length: "brief" } as const;
    expect(scriptRange(brief, scriptSettings({}))).toEqual([60, 120]);
    // The channel's own range belongs to the full length only.
    const own = scriptSettings({ minMinutes: 5, maxMinutes: 8 });
    expect(scriptRange("explainer", own)).toEqual([300, 480]);
    expect(scriptRange(brief, own)).toEqual([60, 120]);
    const pitch = { title: "t", hook: "h", reveal: "r", journey: ["a", "b", "c"], surprises: ["s"], progress: "", ending: "", why: "", factNotes: "" }; // prettier-ignore
    expect(pitchProblems({ pitches: [pitch] }, 1, brief)).toEqual([]);
    expect(pitchProblems({ pitches: [pitch] }, 1, "explainer")[0]).toContain("5 to 9 fit");
    const lines = [0, 1, 2, 3].map((i) => ({ id: `s0${i + 1}`, lineId: crypto.randomUUID(), section: `Part ${i}`, text: "Words", start: i * 10, duration: 9, sourceStart: i * 10, words: [] })); // prettier-ignore
    const timeline = { lines, cues: [] } as unknown as Timeline;
    const clock = videoClock(timeline, brief);
    expect(clock.endScreen!.endF - clock.endScreen!.startF).toBe(5 * clock.fps);
    expect(clock.title).not.toBeNull();
    expect(animationBatches(clock, brief)).toHaveLength(1);
    expect(animationBatches(videoClock(timeline, "explainer"), "explainer")).toHaveLength(3);
  });
});

describe("the channel profile (F02)", () => {
  it("F02-T07: reads each field on its own, and is empty for a new workspace", () => {
    expect(channelProfile({})).toMatchObject({ audience: "", houseRules: [], subscribeLine: "", spellingVariant: "british" }); // prettier-ignore
    const p = channelProfile({ audience: "Cooks", wordsPerMinute: "fast", voice: { provider: "x" } }); // prettier-ignore
    expect(p.audience).toBe("Cooks");
    expect(p.wordsPerMinute).toBe(152);
    expect(p).not.toHaveProperty("voice");
  });

  it("F02-T08: a save touches only the fields it names and rejects a length back to front", () => {
    expect(updateChannelBodySchema.parse({ audience: "Cooks" })).toEqual({ audience: "Cooks" });
    expect(updateChannelBodySchema.safeParse({ minMinutes: 9, maxMinutes: 4 }).success).toBe(false);
    expect(updateChannelBodySchema.safeParse({ subscribeLine: "a\nb" }).success).toBe(false);
  });
});

it("F09-T07: notes count as material, and nothing at all doesn't", () => {
  expect(hasMaterial(researchInputSchema.parse({ search: false, urls: [], pdfs: [] }))).toBe(false);
  expect(hasMaterial(researchInputSchema.parse({ search: false, urls: [], pdfs: [], notes: "Our price list" }))).toBe(true); // prettier-ignore
});

it("F20-T07: a video about AI may name it, but never as how it was made", () => {
  expect(isAboutAi("How does ChatGPT choose its next word?")).toBe(true);
  expect(isAboutAi("Why do we shake hands?")).toBe(false);
  expect(descriptionProblem("How AI images are generated.")).toBe(true);
  expect(descriptionProblem("How AI images are generated.", true)).toBe(false);
  expect(descriptionProblem("This video was made with AI.", true)).toBe(true);
});
