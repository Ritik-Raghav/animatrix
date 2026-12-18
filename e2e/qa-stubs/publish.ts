import type { Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { renderFixture } from "./render.ts";
export async function publishing(page: Page, ready = false) {
  const { project, step: master } = await renderFixture(page);
  master.state = "approved";
  project.currentStep = "publish";
  const step = project.steps[11]!;
  const thumbnails = ["Deep inside", "Still here", "So close"].map((words, i) => ({
    words,
    sky: "#252651",
    accent: ["#932786", "#dc5533", "#2555ca"][i],
    shapes: [
      { kind: "oval", points: [36, 26, 653, 640], fill: ["#df5622", "#e78421", "#5697ff"][i] },
      { kind: "oval", points: [54, 44, 630, 614], fill: ["#ffbd31", "#ffda65", "#d9f5ff"][i] },
      { kind: "oval", points: [138, 130, 567, 551], fill: ["#ff841c", "#ff9821", "#3266ea"][i] },
      { kind: "oval", points: [211, 209, 478, 464], fill: "#ffdf73" },
      { kind: "oval", points: [222, 215, 401, 393], fill: "#fff9eb" },
    ],
  }));
  const kit = {
    renderId: master.current!.id,
    titles: [
      [
        "Why does the Sun take so long to shine?",
        "A question about time that starts with familiar sunlight.",
      ],
      ["The longest part of sunlight’s journey", "Sets up the surprising delay inside the Sun."],
      [
        "Eight minutes to Earth, thousands of years to escape",
        "Puts the contrast in the first line.",
      ],
      [
        "What happens to light inside the Sun?",
        "Names the mystery without giving away the answer.",
      ],
      ["How old is the light on your skin?", "Connects a cosmic timescale to a personal moment."],
    ].map(([title, reason]) => ({ title, reason })),
    titleIndex: 0,
    thumbnails,
    thumbnailIndex: 0,
    intro: "How old is the sunlight falling on you right now?",
    idea: "",
    hashtags: "#science",
    zone: "Asia/Kolkata",
    subscribe: "Subscribe to The Numb Neuron for more simple questions with strange answers.",
    numbers: [],
    chapters: [],
  };
  Object.assign(step, {
    runnable: true,
    state: ready ? "ready" : "awaiting_review",
    version: 2,
    versionCount: ready ? 0 : 1,
    current: ready ? null : { ...master.current, id: crypto.randomUUID(), content: kit },
  });
  await page.route("**/publish/cover-**", (r) =>
    r.fulfill({
      contentType: "image/jpeg",
      body: execFileSync("python3", ["apps/api/src/modules/projects/kit.py"], {
        input: JSON.stringify({
          cover: thumbnails[Number(r.request().url().split("cover-")[1]![0])],
        }),
      }),
    }),
  );
  await page.route("**/script/spelling", (r) =>
    r.fulfill({ json: { words: [], properNouns: [] } }),
  );
  return { project, step };
}
export default async function stub(page: Page) {
  await publishing(page, process.env.QA_KIT === "new");
}
