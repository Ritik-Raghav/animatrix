import type { Page } from "@playwright/test";

/**
 * A project waiting for its pitch to be picked, plus Home's overview, for visual QA of the
 * project screen without the developer's database. Route: /projects/0190dddd-…-000000000001
 */
export const PROJECT_ID = "0190dddd-0000-7000-8000-000000000001";
const NOW = "2026-12-16T10:30:00.000Z";
const STEP_KINDS = [
  "pitches",
  "research",
  "hooks",
  "beats",
  "script",
  "voice",
  "timeline",
  "styleframes",
  "scenes",
  "sound",
  "render",
  "publish",
  "retention",
];

export const PITCHES = [
  {
    title: "The Sun Shouldn't Be Shining",
    hook: "By the rules of ordinary physics, the Sun's core is far too cool for fusion.",
    journey: [
      "Fusion needs two protons to touch",
      "Fifteen million degrees isn't hot enough",
      "Quantum tunnelling lets protons slip through",
      "Almost every collision still fails",
    ],
    surprises: [
      "Gram for gram, your body makes more heat than the Sun",
      "Without quantum mechanics, the Sun would be dark",
    ],
    reveal: "The Sun shines because protons are allowed to cheat.",
    progress: "A thermometer down the side of the screen, with fusion's mark far above the core",
    ending: "Every warm afternoon is quantum mechanics, felt on your skin.",
    why: "A paradox about something everyone sees every day.",
    factNotes:
      "Say the core is about fifteen million degrees; tunnelling raises the odds, it doesn't guarantee fusion.",
  },
  {
    title: "Sunlight Is Older Than You Think",
    hook: "The energy warming your face today left the Sun's core thousands of years ago.",
    journey: [
      "Made in the core",
      "Lost in the radiative zone",
      "Carried up by convection",
      "Eight minutes to Earth",
    ],
    surprises: ["Light bounces around inside the Sun for tens of thousands of years"],
    reveal: "Sunlight is old news by the time it reaches you.",
  },
  {
    title: "The Slowest Fire in the Universe",
    hook: "Gram for gram, the Sun makes less heat than you do.",
    journey: [
      "A star the size of a million Earths",
      "How little each gram makes",
      "Why so slow is so bright",
    ],
    surprises: ["The Sun's power comes from size, not intensity"],
    reveal: "The Sun is bright because it's enormous, not because it burns fast.",
  },
  {
    title: "Why the Sun Hasn't Exploded",
    hook: "The Sun has been fusing hydrogen for 4.6 billion years without blowing itself apart.",
    journey: ["Gravity squeezes in", "Pressure pushes out", "A built-in thermostat"],
    surprises: ["If the core runs hot, the Sun swells and cools itself down"],
    reveal: "Its own weight keeps the fire steady.",
  },
  {
    title: "Counting Ghosts from the Sun's Core",
    hook: "No probe has ever reached the Sun's core, but we count the particles it makes there.",
    journey: [
      "Neutrinos leave the core at once",
      "A tank of cleaning fluid underground",
      "Two-thirds were missing",
      "Neutrinos change type on the way",
    ],
    surprises: ["Trillions of solar neutrinos pass through you every second"],
    reveal: "The missing neutrinos were there all along, in disguise.",
  },
];

function step(kind: string, i: number) {
  const id = `0190dddd-0000-7000-8000-0000000001${String(i).padStart(2, "0")}`;
  if (kind === "pitches")
    return {
      id,
      kind,
      state: "awaiting_review",
      version: 4,
      lockedAt: null,
      staleReason: null,
      updatedAt: NOW,
      runnable: true,
      artefactId: "0190dddd-0000-7000-8000-000000000201",
      current: {
        id: "0190dddd-0000-7000-8000-000000000301",
        n: 2,
        content: { pitches: PITCHES },
        createdBy: "ai",
        modelUsed: "claude-sonnet-5-5",
        promptVersion: "pitches@1",
        note: "More about how we know",
        choice: null,
        approvedAt: null,
        createdAt: NOW,
      },
      versionCount: 2,
      job: null,
    };
  return {
    id,
    kind,
    state: "blocked",
    version: 0,
    lockedAt: null,
    staleReason: null,
    updatedAt: NOW,
    runnable: kind === "research",
    artefactId: null,
    current: null,
    versionCount: 0,
    job: null,
  };
}

export const PROJECT = {
  id: PROJECT_ID,
  title: "The Sun Shouldn't Be Shining",
  slug: "the-sun-shouldnt-be-shining",
  mode: "guided",
  status: "active",
  brief: {
    topic:
      "The Sun Shouldn't Be Shining. By the rules of ordinary physics, the Sun shouldn't be shining.",
    hook: "",
    format: "explainer",
  },
  currentStep: "pitches",
  createdAt: "2026-12-16T10:12:00.000Z",
  updatedAt: NOW,
  steps: STEP_KINDS.map(step),
};

export default async function stub(page: Page) {
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  await page.route(`**/api/v1/workspaces/current/projects/${PROJECT_ID}`, (route) =>
    route.fulfill({ json: PROJECT }),
  );
  await page.route("**/api/v1/workspaces/current/studio", (route) =>
    route.fulfill({
      json: {
        projects: [PROJECT],
        queue: [
          [
            "The Moon Is Stealing Our Days",
            "When dinosaurs walked the Earth, a year had three hundred and seventy-two days.",
          ],
          ["Down to Absolute Zero", "The coldest thing ever measured is on Earth."],
          [
            "You Are 13.8 Billion Years Old",
            "Most of the atoms in your body are almost as old as the universe.",
          ],
        ].map(([title, hook], i) => ({
          id: `0190dddd-0000-7000-8000-00000000040${i}`,
          title,
          hook,
          createdAt: NOW,
        })),
        activity: [],
      },
    }),
  );
}
