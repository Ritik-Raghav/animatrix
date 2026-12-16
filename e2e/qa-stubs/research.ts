import type { Page } from "@playwright/test";
import stub, { PROJECT, PROJECT_ID } from "./project.ts";

export function researchProject() {
  const project = structuredClone(PROJECT);
  project.currentStep = "research";
  Object.assign(project.steps[0]!, { state: "approved" });
  Object.assign(project.steps[0]!.current!, { choice: 0 });
  Object.assign(project.steps[1]!, {
    state: "awaiting_review",
    version: 2,
    versionCount: 1,
    current: {
      ...project.steps[0]!.current,
      id: "0190dddd-0000-7000-8000-000000000302",
      n: 1,
      choice: null,
      content: {
        facts: [
          {
            claim: "The core is the hottest part of the Sun.",
            value: "15 million °C",
            source: "https://science.nasa.gov/sun/facts/",
            quote: "The hottest part of the Sun is its core.",
            confidence: "high",
            verifiedBy: "ai",
            disputed: false,
          },
          {
            claim: "Quantum tunnelling allows protons to fuse.",
            value: "",
            source: { name: "Stellar physics.pdf", page: 12 },
            quote: "Protons can tunnel through the barrier even at lower energies.",
            confidence: "medium",
            verifiedBy: "unverified",
            disputed: false,
          },
        ],
        acts: [
          {
            title: "Inside the Sun",
            summary: "Compare the core with the visible surface.",
            seconds: 180,
          },
          {
            title: "The barrier",
            summary: "Follow two protons as they approach each other.",
            seconds: 300,
          },
          {
            title: "A rare encounter",
            summary: "Show how enough collisions can keep a star shining.",
            seconds: 240,
          },
        ],
        warnings: [],
      },
    },
  });
  return project;
}

export default async function research(page: Page) {
  await stub(page);
  const project = researchProject();
  await page.route("**/api/v1/workspaces/current/projects/" + PROJECT_ID, (route) =>
    route.fulfill({ json: project }),
  );
}
