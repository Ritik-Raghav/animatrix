import type { Page } from "@playwright/test";
import stub, { PROJECT_ID } from "./project.ts";
import { researchProject } from "./research.ts";

const hook = (
  type: string,
  promise: string,
  lines: [string, string, string[]][],
  why: string,
  risk: string,
) => ({
  type,
  promise,
  lines: lines.map(([text, visual, jobs]) => ({ text, visual, jobs })),
  why,
  risk,
});
const promise = "Why the Sun shines at all";
export const hooks = [
  hook(
    "paradox",
    promise,
    [
      [
        "The Sun shouldn't be shining.",
        "The Sun fills the frame, calm and blinding.",
        ["surprise"],
      ],
      [
        "Its core is millions of degrees too cool for the fire that powers it.",
        "A thermometer dives into the core and stops far below a glowing line marked for fusion.",
        ["surprise", "stakes"],
      ],
      [
        "So how is it doing it, right now, over your head?",
        "Pull back to a park on a sunny afternoon, then the flash-forward and the title card.",
        ["question", "promise"],
      ],
    ],
    "The title, word for word, in the first sentence.",
    "A plain claim: the opening picture has to carry it.",
  ),
  hook(
    "you scenario",
    promise,
    [
      [
        "Put your hand in the sunlight.",
        "A hand turns palm-up into a beam of light.",
        ["question"],
      ],
      [
        "That warmth started as two protons doing something physics says they can't.",
        "Inside the hand's warm glow, two protons crash into a wall and one slips through.",
        ["surprise"],
      ],
      [
        "Let's go inside the Sun and catch them doing it.",
        "The camera dives along the beam towards the Sun, then the title card.",
        ["promise"],
      ],
    ],
    "The viewer does something in the first second.",
    "The impossible part arrives at about three seconds.",
  ),
  hook(
    "impossible number",
    promise,
    [
      [
        "Two protons in the Sun's core meet about a hundred billion billion billion times a second.",
        "A storm of collisions fills the screen, too fast to count.",
        ["surprise", "stakes"],
      ],
      [
        "Almost every one of those meetings fails.",
        "The collisions bounce off each other, one after another.",
        ["surprise"],
      ],
      [
        "And that's the only reason you're alive.",
        "The storm resolves into a warm sunrise over a city, then the title card.",
        ["promise"],
      ],
    ],
    "A number too big to picture, then a twist about you.",
    "Big numbers can feel abstract; the comparison has to land.",
  ),
  hook(
    "visual demonstration",
    promise,
    [
      [
        "Try pushing two of these magnets together.",
        "A hand pushes two matching magnets; they slide apart.",
        ["question"],
      ],
      [
        "Protons in the Sun push back like that, only far harder, and they still meet.",
        "The magnets become protons; one passes through the barrier like a ghost.",
        ["surprise"],
      ],
      [
        "That cheat is why the Sun shines.",
        "Pull back from the protons to the whole Sun, then the title card.",
        ["promise"],
      ],
    ],
    "A physical feeling everyone knows.",
    "The magnet analogy needs care: it's a picture of repulsion, not the mechanism.",
  ),
  hook(
    "wrong obvious answer",
    promise,
    [
      [
        "Why does the Sun shine? It's hot enough to burn.",
        "A flickering bonfire, labelled with a confident tick.",
        ["question"],
      ],
      [
        "It isn't. By the rules of ordinary physics, it's far too cool.",
        "The tick turns into a cross; the thermometer falls short.",
        ["surprise"],
      ],
      [
        "The real answer is much stranger.",
        "The bonfire dissolves into a field of quantum waves, then the title card.",
        ["promise"],
      ],
    ],
    "The viewer is wrong, and wants to know why.",
    "A familiar opening question, which some viewers skip.",
  ),
];
const chosen = hooks[1]!;
const scenes: [string, string, string, string[], string, boolean][] = [
  [
    "Inside the Sun",
    "What holds the core together?",
    "Zoom through the solar surface",
    ["question"],
    "",
    true,
  ],
  [
    "Inside the Sun",
    "What keeps protons apart?",
    "Magnets push against a hand",
    ["answer"],
    "",
    false,
  ],
  [
    "The barrier",
    "Can heat overcome the barrier?",
    "A thermometer stops short",
    ["surprise", "stakes"],
    "15 million °C",
    false,
  ],
  [
    "The barrier",
    "What does a proton look like?",
    "A dot spreads into a wave",
    ["answer"],
    "",
    false,
  ],
  [
    "The barrier",
    "Where can the wave go?",
    "A faint tail crosses the wall",
    ["surprise"],
    "",
    true,
  ],
  [
    "A rare encounter",
    "How often does it work?",
    "A field of collisions flickers",
    ["stakes"],
    "",
    false,
  ],
  [
    "A rare encounter",
    "Why does scale matter?",
    "Pull back from a single collision",
    ["surprise"],
    "",
    false,
  ],
  [
    "A rare encounter",
    "How does the light reach us?",
    "Trace a ray to Earth",
    ["payoff"],
    "",
    true,
  ],
];
export const visualLanguage = [
  {
    element: "The core",
    rule: "Deep amber, always lit from inside; it brightens only when fusion happens.",
  },
  {
    element: "Protons",
    rule: "Small warm spheres with a soft rim; when they act as waves they spread into cyan ripples.",
  },
  { element: "The thermometer", rule: "Down the left edge; the only number that stays on screen." },
];
export const beats = [
  ...chosen.lines.map((l, i) => ({
    act: "Cold open",
    question: ["Can I feel it?", "Doing what?", "Where are we going?"][i]!,
    visual: l.visual,
    change: l.visual,
    takeaway: [
      "The warmth is sunlight.",
      "Something impossible makes it.",
      "We'll follow the light back.",
    ][i]!,
    jobs: l.jobs,
    seconds: [3, 4, 5][i]!,
    onScreen: "",
    hero: i === 1,
    line: l.text,
  })),
  ...scenes.map(([act, question, visual, jobs, onScreen, hero], i) => ({
    act,
    question,
    visual,
    change: "Push in from the surface to the core.",
    takeaway: "Pressure and heat shape the reaction.",
    jobs,
    seconds: [35, 42, 96, 95, 100, 94, 99, 96][i]!,
    onScreen,
    hero,
  })),
];
export function storyProject() {
  const project = researchProject();
  const stage = process.env.QA_STORY === "beats" ? "beats" : "hooks";
  project.currentStep = stage;
  Object.assign(project.steps[1]!, { state: "approved" });
  for (const [i, content] of [
    { hooks, wpm: 150 },
    { visualLanguage, beats },
  ].entries()) {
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
