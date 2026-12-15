import type { Page } from "@playwright/test";

/** A populated Voice tab for visual QA: two providers, a default voice, words and a profile. */
const NOW = "2026-12-15T12:00:00.000Z";
const QWEN = "0190cccc-0000-7000-8000-000000000001";
const ELEVEN = "0190cccc-0000-7000-8000-000000000002";

export default async function stub(page: Page) {
  const row = (
    id: string,
    provider: string,
    label: string,
    keyHint: string | null,
    detail: string,
  ) => ({
    id,
    provider,
    label,
    keyHint,
    baseUrl: null,
    status: "connected",
    statusDetail: detail,
    lastTestedAt: NOW,
    createdAt: NOW,
  });
  await page.route("**/api/v1/workspaces/current/voice/providers", (route) =>
    route.fulfill({
      json: {
        providers: [
          row(QWEN, "qwenLocal", "Qwen3-TTS", null, "Connected in 15 ms, 9 voices."),
          row(ELEVEN, "elevenlabs", "ElevenLabs", "8f2c", "Connected in 240 ms, 34 voices."),
        ],
      },
    }),
  );
  await page.route(`**/voice/providers/${QWEN}/voices`, (route) =>
    route.fulfill({
      json: {
        voices: [
          ["aiden", "Aiden", "Sunny American male voice with a clear midrange."],
          ["dylan", "Dylan", "Youthful Beijing male voice with a clear, natural timbre."],
          ["eric", "Eric", "Lively Chengdu male voice with a slightly husky brightness."],
          ["ryan", "Ryan", "Dynamic male voice with strong rhythmic drive."],
          ["serena", "Serena", "Warm, gentle young female voice."],
          ["vivian", "Vivian", "Bright, slightly edgy young female voice."],
        ].map(([id, name, description]) => ({ id, name, description, category: null })),
      },
    }),
  );
  await page.route("**/api/v1/workspaces/current/voice", (route) =>
    route.fulfill({
      json: {
        voice: {
          providerId: QWEN,
          provider: "qwenLocal",
          voiceId: "ryan",
          voiceName: "Ryan",
          settings: { speed: 1, style: "steady, full speaking voice", seed: 1234 },
        },
        pronunciations: [
          { word: "Olbers", spoken: "OL-bers" },
          { word: "Betelgeuse", spoken: "BET-el-jooz" },
          { word: "Kuiper", spoken: "KY-per" },
        ],
        profile: {
          medianPitchHz: 118.4,
          loudnessLufs: -18.6,
          spectralTiltDbPerOctave: -5.4,
          durationSec: 42.3,
          fileName: "narration-reference.wav",
          measuredAt: NOW,
        },
      },
    }),
  );
}
