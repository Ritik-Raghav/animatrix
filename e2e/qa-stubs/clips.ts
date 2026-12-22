import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/**
 * Three standalone animations: one rendered, one generating, one failed. Routes: /animation,
 * /animation/0190dddd-0000-7000-8000-0000000000c1 (rendered) and …c2 (generating).
 */
export const CLIP_IDS = {
  rendered: "0190dddd-0000-7000-8000-0000000000c1",
  working: "0190dddd-0000-7000-8000-0000000000c2",
  failed: "0190dddd-0000-7000-8000-0000000000c3",
} as const;
const W = "/api/v1/workspaces/current/clips";
const video = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 18, 10, 30 - minutes)).toISOString();

export function clips() {
  const media = (id: string, file: string) => `${W}/${id}/media/${file}`;
  return [
    {
      id: CLIP_IDS.working,
      title: "Your eyes see the past",
      script:
        "Every light you see left its source a moment ago. The Sun you see is eight minutes old. The stars are older still.",
      seconds: 30,
      format: "explainer",
      tone: "curious",
      createdAt: at(12),
      updatedAt: at(2),
      preview: null,
      renders: [],
      outOfDate: false,
      summary: "",
      warnings: [],
      revision: 0,
      job: {
        id: "0190dddd-0000-7000-8000-0000000000d2",
        kind: "clip_generate",
        state: "running",
        progress: 37,
        phase: "The animator is writing the scenes",
        error: null,
        createdAt: at(10),
      },
    },
    {
      id: CLIP_IDS.rendered,
      title: "Light from the Sun is eight minutes old",
      script:
        "Light from the Sun is eight minutes old when it reaches you.\n\nLook at a star and you see it as it was years ago. The night sky is a picture of the past.",
      seconds: 20,
      format: "short",
      tone: "curious",
      createdAt: at(300),
      updatedAt: at(90),
      preview: media(CLIP_IDS.rendered, "preview-r2.mp4"),
      renders: [
        { quality: "4k", url: media(CLIP_IDS.rendered, "4k-r2.mp4"), bytes: 186_400_000, current: true, at: at(90) }, // prettier-ignore
        { quality: "1080p", url: media(CLIP_IDS.rendered, "1080p-r1.mp4"), bytes: 41_200_000, current: false, at: at(200) }, // prettier-ignore
      ],
      outOfDate: false,
      summary:
        "A glowing Sun on the left, a small Earth on the right; a beam of light travels between them with a clock counting eight minutes, then the camera pulls back to a starfield where each star's light is labelled with its age.",
      warnings: [],
      revision: 2,
      job: {
        id: "0190dddd-0000-7000-8000-0000000000d1",
        kind: "clip_render",
        state: "succeeded",
        progress: 100,
        phase: "Rendering 4K",
        error: null,
        createdAt: at(120),
      },
    },
    {
      id: CLIP_IDS.failed,
      title: "Why the sky is dark at night",
      script: "If the universe went on forever, every line of sight would end on a star.",
      seconds: 15,
      format: "explainer",
      tone: "curious",
      createdAt: at(2000),
      updatedAt: at(1900),
      preview: null,
      renders: [],
      outOfDate: false,
      summary: "",
      warnings: [],
      revision: 0,
      job: {
        id: "0190dddd-0000-7000-8000-0000000000d3",
        kind: "clip_generate",
        state: "failed",
        progress: 12,
        phase: null,
        error: { code: "no_model", message: "No model is chosen for Animation." },
        createdAt: at(1950),
      },
    },
  ];
}

export default async function stub(page: Page) {
  const list = clips();
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  await page.route(new RegExp(`${W}(\\?.*)?$`), (route) =>
    route.fulfill({ json: { clips: list } }),
  );
  await page.route(`**${W}/*`, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const clip = list.find((c) => c.id === id);
    return clip
      ? route.fulfill({ json: clip })
      : route.fulfill({ status: 404, json: { title: "Not found", detail: "No animation with that id." } }); // prettier-ignore
  });
  await page.route(`**${W}/*/media/**`, (route) =>
    route.fulfill({ status: 200, contentType: "video/mp4", body: video }),
  );
}
