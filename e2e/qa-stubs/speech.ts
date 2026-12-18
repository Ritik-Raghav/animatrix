import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/**
 * Three standalone speeches: one voiced with a flagged line, one being voiced, one failed, and a
 * saved default voice. Routes: /speech, /speech/0190dddd-0000-7000-8000-0000000000e1 (voiced).
 */
export const SPEECH_IDS = {
  voiced: "0190dddd-0000-7000-8000-0000000000e1",
  working: "0190dddd-0000-7000-8000-0000000000e2",
  failed: "0190dddd-0000-7000-8000-0000000000e3",
} as const;
const W = "/api/v1/workspaces/current/speech";
const audio = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 18, 10, 30 - minutes)).toISOString();
const line = (n: number, text: string, start: number | null, duration: number | null, warnings: string[] = []) => ({
  id: `0190dddd-0000-7000-8000-0000000001${String(n).padStart(2, "0")}`,
  text,
  start,
  duration,
  warnings,
}); // prettier-ignore
const BUILD = "0190dddd-0000-7000-8000-0000000000f1";

export function speeches() {
  return [
    {
      id: SPEECH_IDS.working,
      title: "Your eyes see the past",
      text: "Every light you see left its source a moment ago. The Sun you see is eight minutes old.",
      pace: "explainer",
      takes: 3,
      createdAt: at(8),
      updatedAt: at(1),
      voiceName: null,
      audio: null,
      outOfDate: false,
      lines: [
        line(11, "Every light you see left its source a moment ago.", null, null),
        line(12, "The Sun you see is eight minutes old.", null, null),
      ],
      job: {
        id: "0190dddd-0000-7000-8000-0000000000f2",
        state: "running",
        progress: 46,
        phase: "Checking takes for accuracy, pace and drawl",
        error: null,
        createdAt: at(6),
        lineId: null,
      },
    },
    {
      id: SPEECH_IDS.voiced,
      title: "Light from the Sun is eight minutes old",
      text: "Light from the Sun is eight minutes old when it reaches you. Look at a star and you see it as it was years ago. The night sky is a picture of the past.",
      pace: "explainer",
      takes: 3,
      createdAt: at(300),
      updatedAt: at(90),
      voiceName: "Aiden",
      audio: {
        wav: `${W}/${SPEECH_IDS.voiced}/media/${BUILD}/narration.wav`,
        mp3: `${W}/${SPEECH_IDS.voiced}/media/${BUILD}/narration.mp3`,
        duration: 11.4,
        peaks: [],
      },
      outOfDate: false,
      lines: [
        line(1, "Light from the Sun is eight minutes old when it reaches you.", 0, 3.6),
        line(2, "Look at a star and you see it as it was years ago.", 4.1, 3.3, [
          "“years” is drawn out at the end of the line",
        ]),
        line(3, "The night sky is a picture of the past.", 7.9, 3.1),
      ],
      job: {
        id: "0190dddd-0000-7000-8000-0000000000f3",
        state: "succeeded",
        progress: 100,
        phase: null,
        error: null,
        createdAt: at(120),
        lineId: null,
      },
    },
    {
      id: SPEECH_IDS.failed,
      title: "Why the sky is dark at night",
      text: "If the universe went on forever, every line of sight would end on a star.",
      pace: "short",
      takes: 2,
      createdAt: at(2000),
      updatedAt: at(1900),
      voiceName: null,
      audio: null,
      outOfDate: false,
      lines: [line(21, "If the universe went on forever, every line of sight would end on a star.", null, null)], // prettier-ignore
      job: {
        id: "0190dddd-0000-7000-8000-0000000000f4",
        state: "failed",
        progress: 10,
        phase: null,
        error: { code: "voice", message: "Free GPU memory and start the on-demand TTS preview server." }, // prettier-ignore
        createdAt: at(1950),
        lineId: null,
      },
    },
  ];
}

export default async function stub(page: Page) {
  const list = speeches();
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  await page.route("**/api/v1/workspaces/current/voice", (route) =>
    route.fulfill({
      json: {
        voice: {
          providerId: "0190dddd-0000-7000-8000-0000000000aa",
          provider: "qwenLocal",
          voiceId: "aiden",
          voiceName: "Aiden",
          settings: { speed: 1, style: "", seed: 1234 },
        },
        pronunciations: [],
        profile: null,
      },
    }),
  );
  await page.route(`**${W}`, (route) => route.fulfill({ json: { speeches: list } }));
  await page.route(`**${W}/*`, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const speech = list.find((s) => s.id === id);
    return speech
      ? route.fulfill({ json: speech })
      : route.fulfill({ status: 404, json: { title: "Not found", detail: "No speech with that id." } }); // prettier-ignore
  });
  await page.route(`**${W}/*/media/**`, (route) =>
    route.fulfill({ status: 200, contentType: "audio/mp4", body: audio }),
  );
}
