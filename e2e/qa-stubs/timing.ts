import type { Page } from "@playwright/test";
import { fixture, prepare } from "./narration.ts";

export async function timing(page: Page) {
  const { project, step, content } = fixture();
  Object.assign(step, { state: "locked" });
  project.currentStep = "styleframes";
  const timeline = project.steps[6]!;
  Object.assign(timeline, {
    runnable: true,
    state: "approved",
    version: 1,
    versionCount: 1,
    current: {
      ...step.current,
      id: crypto.randomUUID(),
      createdBy: "user",
      n: 1,
      content: {
        total: content.duration,
        lines: content.lines.map((l, i) => ({
          ...l,
          lineId: l.id,
          id: "s0" + (i + 1),
          section: "Opening",
          sourceStart: l.start,
          text: l.words.map((w) => w.w).join(" "),
        })),
        edits: {
          buildId: content.buildId,
          cues: [{ name: "Solar surface", lineId: content.lines[1]!.id, index: 3 }],
        },
        cues: [],
      },
    },
  });
  await prepare(page, project);
  return { project, timeline, content };
}
export default async function stub(page: Page) {
  await timing(page);
}
