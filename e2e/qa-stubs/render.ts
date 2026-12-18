import type { Page } from "@playwright/test";
import { sound } from "./sound.ts";
import { readFileSync } from "node:fs";
export async function renderFixture(page: Page, ready = false) {
  const { project, step: audio, body } = await sound(page);
  audio.state = "approved";
  body.stage = "mix";
  body.picks = [];
  project.currentStep = "render";
  const step = project.steps[10]!;
  const checks = [
    {
      name: "Picture and duration",
      detail: "3840 × 2160 · 3,150 frames · 52.5 s",
      status: "pass",
      frame: null,
    },
    { name: "Integrated loudness", detail: "−14.0 LUFS", status: "pass", frame: null },
    { name: "True peak", detail: "−1.3 dBTP", status: "pass", frame: null },
    {
      name: "Layout",
      detail: "The temperature label crosses the edge of the frame.",
      status: "fail",
      frame: 30,
    },
    {
      name: "Frozen frames",
      detail: "Check the hold on the solar core.",
      status: "warn",
      frame: 45,
    },
    {
      name: "Approved mix sync",
      detail: "12 windows with zero sample offset.",
      status: "pass",
      frame: null,
    },
    {
      name: "Chunk joins",
      detail: "7 joins compared with independent stills.",
      status: "pass",
      frame: null,
    },
  ];
  const report = {
    jobId: crypto.randomUUID(),
    soundId: audio.current!.id,
    timingId: body.timingId,
    animationId: body.animationId,
    preset: "4k60",
    width: 3840,
    height: 2160,
    frames: 3150,
    fps: 60,
    bytes: 85400000,
    chunks: 8,
    reused: 2,
    software: [],
    checks,
    override: null,
  };
  Object.assign(step, {
    runnable: true,
    state: ready ? "ready" : "awaiting_review",
    version: 2,
    versionCount: ready ? 0 : 1,
    current: ready
      ? null
      : { ...audio.current, id: crypto.randomUUID(), n: 1, modelUsed: "Remotion", content: report },
  });
  const video = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));
  await page.route("**/render/media/**", (r) => {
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
  return { project, step };
}
export default async function stub(page: Page) {
  await renderFixture(page, process.env.QA_RENDER === "new");
}
