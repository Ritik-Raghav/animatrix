import type { Page } from "@playwright/test";
import stub, { PROJECT_ID } from "./project.ts";
import { researchProject } from "./research.ts";

export const hooks = [
  {
    style: "question",
    opening: "Why is the Sun too cold to shine?",
    visual: "A thermometer falls short of the mark for fusion.",
  },
  {
    style: "impossible fact",
    opening: "The Sun shines through a wall.",
    visual: "Two protons approach a barrier inside the core.",
  },
  {
    style: "you scenario",
    opening: "You’re inside the Sun. How do you escape?",
    visual: "Follow a photon through a maze of collisions.",
  },
  {
    style: "demonstration",
    opening: "Try pushing these two magnets together.",
    visual: "A hand feels the resistance between matching poles.",
  },
  {
    style: "countdown",
    opening: "Eight minutes until this light reaches you.",
    visual: "A clock begins as a ray leaves the surface.",
  },
];
const scenes = [
  ["What holds the core together?", "Zoom through the solar surface", "Set the scale"],
  ["What keeps protons apart?", "Magnets push against a hand", "Show resistance"],
  ["Can heat overcome the barrier?", "A thermometer stops short", "Raise the stakes"],
  ["What does a proton look like?", "A dot spreads into a wave", "Change the picture"],
  ["Where can the wave go?", "A faint tail crosses the wall", "Reveal tunnelling"],
  ["How often does it work?", "A field of collisions flickers", "Show the odds"],
  ["Why does scale matter?", "Pull back from a single collision", "Connect the clues"],
  ["How does the light reach us?", "Trace a ray to Earth", "Pay off the opening"],
];
export const beats = [
  {
    question: hooks[1]!.opening,
    job: "Cold open",
    visual: hooks[1]!.visual,
    change: hooks[1]!.visual,
    takeaway: hooks[1]!.opening,
    seconds: 3,
    surprise: true,
  },
  ...scenes.map(([question, visual, job], i) => ({
    question,
    visual,
    job,
    change: "Push in from the surface to the core.",
    takeaway: "Pressure and heat shape the reaction.",
    seconds: [35, 42, 96, 95, 100, 94, 99, 96][i],
    surprise: i % 2 === 0,
  })),
];
export function storyProject() {
  const project = researchProject();
  const stage = process.env.QA_STORY === "beats" ? "beats" : "hooks";
  project.currentStep = stage;
  Object.assign(project.steps[1]!, { state: "approved" });
  for (const [i, content] of [{ hooks, wpm: 150 }, { beats }].entries()) {
    const approved = stage === "beats" && i === 0;
    Object.assign(project.steps[i + 2]!, {
      state: approved ? "approved" : "awaiting_review",
      runnable: true,
      version: 2,
      versionCount: 1,
      current: {
        ...project.steps[1]!.current,
        id: "0190dddd-0000-7000-8000-00000000030" + (i + 3),
        content,
        choice: approved ? 1 : null,
        note: null,
      },
    });
  }
  return project;
}
export async function base(page: Page, project: ReturnType<typeof storyProject>) {
  await stub(page);
  await page.route("**/api/v1/workspaces/current/voice", (route) =>
    route.fulfill({ json: { voice: null, pronunciations: [], profile: null } }),
  );
  await page.route("**/api/v1/workspaces/current/projects/" + PROJECT_ID, (route) =>
    route.fulfill({ json: project }),
  );
}
export default async function story(page: Page) {
  await base(page, storyProject());
}
