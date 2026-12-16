import type { Page } from "@playwright/test";
import { timing } from "./timing.ts";

function circle(x: number, y: number, r: number) {
  const h = Math.round(0.5523 * r);
  return `M${x - r} ${y}C${x - r} ${y - h} ${x - h} ${y - r} ${x} ${y - r}C${x + h} ${y - r} ${x + r} ${y - h} ${x + r} ${y}C${x + r} ${y + h} ${x + h} ${y + r} ${x} ${y + r}C${x - h} ${y + r} ${x - r} ${y + h} ${x - r} ${y}Z`;
}
const layer = (d: string, colour: string, stroke = 0) => ({ d, colour, stroke });
const object = (model: number, x: number, y: number, size: number, angle = 0) => ({
  model,
  x,
  y,
  size,
  angle,
});
export async function frames(page: Page) {
  const { project, timeline, content } = await timing(page);
  const step = project.steps[7]!;
  const models = [
    {
      name: "Sun in section",
      layers: [
        layer(circle(100, 100, 97), "accent", 1),
        layer(circle(100, 100, 90), "secondary"),
        layer(circle(94, 94, 83), "accent"),
        layer("M14 84Q54 19 118 19Q36 8 14 84Z", "text"),
        layer("M100 100L164 30Q221 98 168 163Z", "background"),
        layer("M100 100L153 43Q204 100 158 153Z", "secondary"),
        layer("M100 100L139 58Q176 100 142 139Z", "shadow"),
        layer("M100 100L127 71Q151 100 129 127Z", "primary"),
        layer(circle(100, 100, 20), "text"),
        layer(
          "M22 103Q39 149 69 154M64 47Q92 30 118 40M49 84Q30 117 64 137M85 160Q99 165 121 157",
          "secondary",
          3,
        ),
        layer("M20 62Q16 28 53 24M65 186Q32 206 36 165M119 12Q144 -6 153 29", "accent", 3),
      ],
    },
    {
      name: "Orbital path",
      layers: [
        layer(circle(100, 100, 97), "shadow", 0.5),
        layer(circle(100, 100, 76), "shadow", 0.6),
        layer(circle(100, 100, 55), "shadow", 0.6),
        layer(circle(176, 100, 3), "primary"),
        layer(circle(3, 100, 2), "text"),
      ],
    },
    {
      name: "Earth",
      layers: [
        layer(circle(100, 100, 92), "primary"),
        layer("M60 17Q118 54 101 102Q157 115 119 190Q195 172 192 97Q183 0 60 17Z", "shadow"),
        layer("M18 78L41 50L82 62L68 89L81 112L58 154L42 106Z", "text"),
        layer("M113 27L154 49L147 67L120 61Z", "primary"),
      ],
    },
  ];
  const boards = [0, 2.5, 5, 7.5, 10, 15, 20, 25].map((start, i) => ({
    title: [
      "Where is the heat?",
      "The visible surface",
      "A star in layers",
      "Inside the Sun",
      "A deeper look",
      "The core",
      "A question of scale",
      "Back to the surface",
    ][i],
    lineId: content.lines[Math.floor(start / 5)]!.id,
    start,
    keyframe: true,
    label: i === 5 ? "15 million °C" : "",
    review: i === 1 ? "approved" : "pending",
    comment: "",
    treatment: i >= 3 && i < 5 ? "flat" : "neon",
    motion: i % 2 ? "pull" : "push",
    objects: [
      object(1, 42, 44, 126, 15),
      object(
        i === 6 ? 2 : 0,
        42 + (i % 3) * 8,
        44,
        [76, 130, 86, 88, 108, 155, 70, 64][i]!,
        -i * 18,
      ),
      object(i === 6 ? 0 : 2, 82, 65, 15),
    ],
  }));
  const book = {
    timingId: timeline.current!.id,
    look: "mixed",
    direction: "Use warm layers for the Sun and cool rings to show distance.",
    colours: {
      background: "#04070F",
      primary: "#33D4F2",
      accent: "#FFB238",
      text: "#F2F5FB",
      secondary: "#FF4F9E",
      shadow: "#13265A",
    },
    models,
    boards,
  };
  Object.assign(step, {
    state: "awaiting_review",
    runnable: true,
    version: 1,
    versionCount: 1,
    current: {
      ...timeline.current,
      id: crypto.randomUUID(),
      createdBy: "ai",
      modelUsed: "test",
      content: book,
    },
  });
  return { project, step, book };
}
export default async function stub(page: Page) {
  const { project } = process.env.QA_READY ? await timing(page) : await frames(page);
  if (process.env.QA_READY) Object.assign(project.steps[7]!, { runnable: true, state: "ready" });
  if (process.env.QA_WIDE) project.brief.format = "explainer";
  if (process.env.QA_TAB)
    await page.addInitScript((name) => {
      const observer = new MutationObserver(() => {
        const button = Array.from(document.querySelectorAll("button")).find(
          (b) => b.textContent === name,
        );
        if (button) {
          observer.disconnect();
          button.click();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
    }, process.env.QA_TAB);
}
