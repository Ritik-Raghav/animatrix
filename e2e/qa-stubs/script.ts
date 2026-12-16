import type { Page } from "@playwright/test";
import { base, storyProject } from "./story.ts";

export const opening = "Where is the hottest place in the Sun?";
export function scriptProject() {
  const project = storyProject();
  project.currentStep = "script";
  project.brief.format = "short";
  Object.assign(project.steps[2]!, { state: "approved" });
  Object.assign(project.steps[2]!.current!, { choice: 1 });
  Object.assign(project.steps[3]!, { state: "approved" });
  const lines = [
    [opening, "surprise, question", "Zoom into the solar disc."],
    [
      "Picture the bright surface of the Sun in a photograph, then imagine peeling that outer layer away.",
      "answer",
      "Lift the outer shell.",
    ],
    [
      "Beneath that layer, the temperature climbs with every step towards the centre.",
      "stakes",
      "Track the rising temperature.",
    ],
    [
      "At the core, the temperature reaches about 15 million degrees Celsius.",
      "surprise",
      "Show the core in cross section.",
    ],
    [
      "That tiny region at the centre is the hottest part of the entire Sun.",
      "answer",
      "Highlight the central region.",
    ],
    [
      "So the brightest part you can see hides something far hotter, buried deep inside.",
      "payoff",
      "Pull back to the visible surface.",
    ],
  ].map(([text, job, visual], i) => ({
    id: "0190dddd-0000-7000-8000-00000000050" + i,
    text,
    job,
    visual,
    section: i === 0 ? "Cold open" : i < 3 ? "Below the surface" : "The core",
    surprise: i === 0 || i === 3,
    transition: i < 2,
    facts: i < 2 ? [] : [1],
    opens: "",
    closes: "",
  }));
  Object.assign(project.steps[4]!, {
    state: "awaiting_review",
    version: 2,
    runnable: true,
    versionCount: 1,
    current: {
      ...project.steps[1]!.current!,
      id: "0190dddd-0000-7000-8000-000000000305",
      note: null,
      n: 1,
      content: {
        researchVersion: project.steps[1]!.current!.id,
        promise: "The hottest place in the Sun",
        lines,
      },
    },
  });
  return project;
}
export async function setup(page: Page, project: ReturnType<typeof scriptProject>) {
  await base(page, project);
  await page.route("**/api/v1/workspaces/current/script/settings", (r) =>
    r.fulfill({ json: { wordsPerMinute: 150, spellingVariant: "british", dictionary: [] } }),
  );
  await page.route("**/api/v1/workspaces/current/script/spelling", (r) =>
    r.fulfill({ json: { words: [], properNouns: [] } }),
  );
}
export default async function stub(page: Page) {
  await setup(page, scriptProject());
}
