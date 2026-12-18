import { describe, expect, it } from "vitest";
import {
  creditsText,
  licenceProblem,
  mixOnTarget,
  soundCreditSchema,
  soundReviewOnly,
  soundSchema,
  type Sound,
} from "./sound";

const credit = (over: Partial<Parameters<typeof soundCreditSchema.parse>[0]> = {}) =>
  soundCreditSchema.parse({
    title: "Mysterious Night",
    creator: "BusinessStar",
    page: "https://pixabay.com/music/electronic-mysterious-night-456928/",
    licence: "pixabay",
    ...over,
  });

describe("Sound (F17)", () => {
  it("F17-T01: CC BY-NC and unknown licences are blocked; CC BY needs its credit line", () => {
    expect(licenceProblem(credit())).toBeNull();
    expect(licenceProblem(credit({ licence: "own" }))).toBeNull();
    expect(licenceProblem(credit({ licence: "cc-by-nc" }))).toMatch(/isn't allowed/);
    expect(licenceProblem(credit({ licence: "bbc" }))).toMatch(/isn't allowed/);
    expect(licenceProblem(credit({ licence: "unknown" }))).toMatch(/isn't allowed/);
    expect(licenceProblem(credit({ licence: "cc-by" }))).toMatch(/credit line/);
    expect(licenceProblem(credit({ licence: "cc-by", attribution: "Song by A (CC BY 4.0)" }))).toBeNull(); // prettier-ignore
  });

  it("F17-T08: credits list every used sound once, music first, never our own syntheses", () => {
    const text = creditsText([
      { kind: "sfx", credit: credit({ title: "Whoosh Cinematic", creator: "LordSonny", page: "https://pixabay.com/sound-effects/w/" }) }, // prettier-ignore
      { kind: "music", credit: credit() },
      { kind: "music", credit: credit() },
      { kind: "sfx", credit: credit({ title: "glass-ping", licence: "own", page: "" }) },
      { kind: "music", credit: credit({ title: "Frightmare", licence: "youtube-audio-library", page: "", attribution: "Frightmare by Jimena Contreras" }) }, // prettier-ignore
    ]);
    expect(text).toBe(
      [
        "Music:",
        "Mysterious Night by BusinessStar (Pixabay Content License) https://pixabay.com/music/electronic-mysterious-night-456928/",
        "Frightmare by Jimena Contreras",
        "",
        "Sound effects:",
        "Whoosh Cinematic by LordSonny (Pixabay Content License) https://pixabay.com/sound-effects/w/",
      ].join("\n"),
    );
    expect(creditsText([{ kind: "sfx", credit: credit({ licence: "own" }) }])).toBe("");
  });

  it("F17-T03: the master is on target at −14 ±0.5 LUFS with true peaks at most −1 dBTP", () => {
    expect(mixOnTarget({ lufs: -14.2, tp: -1.3 })).toBe(true);
    expect(mixOnTarget({ lufs: -13.2, tp: -1.3 })).toBe(false);
    expect(mixOnTarget({ lufs: -14, tp: -0.8 })).toBe(false);
  });

  it("F17-T09: a review only skips or restores picks and adds comments", () => {
    const sound: Sound = soundSchema.parse({
      timingId: crypto.randomUUID(),
      animationId: crypto.randomUUID(),
      stage: "picks",
      plan: "Music by act",
      picks: [
        { id: crypto.randomUUID(), kind: "sfx", need: "Thunder far away", page: "https://pixabay.com/sound-effects/thunder/", state: "proposed" }, // prettier-ignore
      ],
      cues: { sfx: { hits: [] }, music: null },
      used: [],
      mix: null,
      comments: [],
      summary: "",
      revision: 1,
    });
    const skipped = structuredClone(sound);
    skipped.picks[0]!.state = "skipped";
    skipped.comments = [{ t: 4.2, text: "Softer here" }];
    expect(soundReviewOnly(sound, skipped)).toBe(true);
    const added = structuredClone(sound);
    added.picks[0]!.state = "added";
    expect(soundReviewOnly(sound, added)).toBe(false);
    const recued = structuredClone(sound);
    recued.cues = { sfx: { hits: [{ sfx: "boom", at: "s01", lvl: -10 }] }, music: null };
    expect(soundReviewOnly(sound, recued)).toBe(false);
  });
});
