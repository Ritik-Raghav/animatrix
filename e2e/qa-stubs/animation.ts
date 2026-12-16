import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { frames } from "./styleframes.ts";

/** A short preview rendered by the renderer's own smoke test (quarter size, scaled down). */
const video = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));

/**
 * Animation with three batches: the first approved, the second ready to review with a comment
 * and a layout finding, the third not animated yet. QA_ANIMATION=new shows the first run.
 */
export async function animation(page: Page) {
  const { project, step: styleframes } = await frames(page);
  Object.assign(styleframes, { state: "approved" });
  project.currentStep = "scenes";
  project.brief.format = "explainer";
  const timeline = project.steps[6]!;
  const lines = (timeline.current!.content as unknown as { lines: { section: string }[] }).lines;
  // Three sections, so the video splits into three batches.
  lines.forEach(
    (l, i) => (l.section = ["Cold open", "The surface", "The core"][Math.floor(i / 2)]!),
  );
  const batch = (
    index: number,
    review: "pending" | "review" | "approved",
    extra: Record<string, unknown> = {},
  ) => ({
    index,
    firstLine: `s0${index * 2 + 1}`,
    lastLine: `s0${index * 2 + 2}`,
    startF: [0, 690, 1290][index]!,
    endF: [689, 1289, 3149][index]!,
    sections: [["Cold open"], ["The surface"], ["The core"]][index]!,
    review,
    preview: review === "pending" ? null : `animation/p/batch${index + 1}-r1.mp4`,
    audit: [],
    errors: [],
    comments: [] as { frame: number; text: string }[],
    summary: "",
    revision: review === "pending" ? 0 : 1,
    ...extra,
  });
  const content = {
    timingId: timeline.current!.id,
    framesId: styleframes.current!.id,
    fps: 60,
    totalFrames: 3150,
    batches: [
      batch(0, "approved"),
      batch(1, "review", {
        audit: [{ from: 840, to: 900, issue: 'TEXT×TEXT "15 MILLION °C" ↔ "CORE"' }],
        comments: [{ frame: 760, text: "Hold the cutaway a beat longer before the rays move." }],
        summary:
          "The surface: the camera dives through the photosphere into convection cells (neon), then a flat cutaway of the layers with the granules boiling on top. The core: still to animate.",
      }),
      batch(2, "pending"),
    ],
  };
  const step = project.steps[8]!;
  Object.assign(step, {
    runnable: true,
    state: process.env.QA_ANIMATION === "new" ? "ready" : "awaiting_review",
    version: 3,
    versionCount: 3,
    current:
      process.env.QA_ANIMATION === "new"
        ? null
        : {
            ...styleframes.current,
            id: crypto.randomUUID(),
            n: 3,
            createdBy: "user",
            modelUsed: null,
            content,
          },
  });
  await page.route("**/animation/preview/**", (r) => {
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
  return { project, step, content };
}

export default async function stub(page: Page) {
  const { step } = await animation(page);
  // QA_RUNNING=1: batch 2 is being revised, partway through the layout audit.
  if (process.env.QA_RUNNING)
    Object.assign(step, {
      state: "running",
      job: {
        id: crypto.randomUUID(),
        state: "running",
        progress: 58,
        phase: "Checking the layout every sixth frame",
        error: null,
        createdAt: new Date(Date.now() - 34 * 60_000).toISOString(),
      },
    });
}
