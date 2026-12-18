import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { animation } from "./animation.ts";

const video = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));
const pixabay = (title: string, creator: string, page: string, kind: "music" | "sfx" = "sfx") => ({
  name: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  kind,
  credit: { title, creator, page, licence: "pixabay", attribution: "" },
});

/**
 * Sound with one new sound waiting, one added and a mix to review. QA_SOUND=new shows the first
 * run, QA_SOUND=mix a mix with every pick resolved.
 */
export async function sound(page: Page) {
  const { project, step: scenes, content } = await animation(page);
  Object.assign(scenes, { state: "approved" });
  content.batches.forEach((b) => (b.review = "approved"));
  project.currentStep = "sound";
  const resolved = process.env.QA_SOUND === "mix";
  const body = {
    timingId: project.steps[6]!.current!.id,
    animationId: scenes.current!.id,
    stage: resolved ? "mix" : "picks",
    plan: "# Sound plan\n\n| Act | Time | Mood |\n|---|---|---|\n| Cold open | 0:00–0:11 | a held breath under the glass |\n| The surface | 0:11–0:21 | curious, glassy arpeggios |\n| The core | 0:21–0:52 | warm and resolved |\n",
    picks: [
      {
        id: "0190dddd-0000-7000-8000-0000000000a1",
        kind: "sfx",
        need: "A thin glass ring as light passes through the pane",
        title: "Crystal Glass Ring",
        creator: "Universfield",
        page: "https://pixabay.com/sound-effects/crystal-glass-ring-0000/",
        licence: "pixabay",
        why: "A real glass resonance the synthesis can’t match",
        state: resolved ? "skipped" : "proposed",
        assetId: null,
      },
      {
        id: "0190dddd-0000-7000-8000-0000000000a2",
        kind: "music",
        need: "Warm, resolved piano for the end",
        title: "Emotional Piano",
        creator: "AtlasAudio",
        page: "https://pixabay.com/music/orchestral-emotional-piano-640146/",
        licence: "pixabay",
        why: "",
        state: "added",
        assetId: "0190dddd-0000-7000-8000-0000000000b2",
      },
    ],
    cues: { sfx: { hits: [] }, music: null },
    used: [
      pixabay("Mysterious Night", "BusinessStar", "https://pixabay.com/music/electronic-mysterious-night-456928/", "music"), // prettier-ignore
      pixabay("Emotional Piano", "AtlasAudio", "https://pixabay.com/music/orchestral-emotional-piano-640146/", "music"), // prettier-ignore
      pixabay("Whoosh Cinematic", "LordSonny", "https://pixabay.com/sound-effects/film-special-effects-whoosh-cinematic-161021/"), // prettier-ignore
      { name: "glass-ping", kind: "sfx", credit: { title: "glass-ping", creator: "The Numb Neuron", page: "", licence: "own", attribution: "" } }, // prettier-ignore
    ],
    mix: {
      wav: "sound/p/r1/final_mix.wav",
      preview: "sound/p/r1/picture-mix.mp4",
      lufs: -14.02,
      tp: -1.42,
      duration: 52.5,
      masking: { sfxClosePct: 0.31, musicUnder: [16.2, 18.9, 20.7, 22.4, 25.1] },
      warnings: [],
    },
    comments: [{ t: 12.4, text: "The ring is a touch loud against “pane”." }],
    summary:
      "Mysterious Night carries the cold open and fades out under the title; glassy synthesised pings land on each pane, a soft whoosh follows the camera through the glass, and the added piano closes the video on a resolved chord.",
    revision: 1,
  };
  const step = project.steps[9]!;
  Object.assign(step, {
    runnable: true,
    state: process.env.QA_SOUND === "new" ? "ready" : "awaiting_review",
    version: 2,
    versionCount: 2,
    current:
      process.env.QA_SOUND === "new"
        ? null
        : { ...scenes.current, id: crypto.randomUUID(), n: 2, createdBy: "ai", modelUsed: "opus", content: body }, // prettier-ignore
  });
  await page.route("**/sound/media/**", (r) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(r.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0);
    const end = Math.min(Number(range?.[2] || video.length - 1), video.length - 1);
    return r.fulfill({
      status: range ? 206 : 200,
      contentType: "video/mp4",
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${video.length}` } : {}),
      },
      body: video.subarray(start, end + 1),
    });
  });
  return { project, step, body };
}

export default async function stub(page: Page) {
  await sound(page);
}
