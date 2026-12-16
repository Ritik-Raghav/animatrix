import type { Page } from "@playwright/test";
import { scriptProject, setup } from "./script.ts";

const voice = {
  providerId: crypto.randomUUID(),
  provider: "qwenLocal",
  voiceName: "Aiden",
  voiceId: "aiden",
  settings: { speed: 1, style: "", seed: 7000 },
};
export function fixture() {
  const project = scriptProject();
  project.currentStep = "voice";
  const script = project.steps[4]!;
  Object.assign(script, { state: "locked" });
  const lines = (script.current!.content as unknown as { lines: { id: string; text: string }[] })
    .lines;
  const peaks = Array.from(
    { length: 256 },
    (_, i) => 0.08 + Math.abs(Math.sin(i * 9) * Math.cos(i / 15) * Math.sin(i / 4)),
  );
  const ref = { f0Hz: 139, levelDb: -20, tiltDb: -9 };
  const clips = lines.map((l, i) => ({
    id: l.id,
    start: i * 5,
    duration: 5,
    warnings: [] as string[],
    words: l.text.split(" ").map((w, j) => ({ w, s: j / 4, e: (j + 1) / 4 })),
  }));
  const tracks = clips.map((line, j) => {
    const takes = [3.4, 3.1, 3.6, 3.3, 3.5].map((duration, i) => ({
      id: crypto.randomUUID(),
      seed: 10 + i,
      words: line.words,
      peaks,
      duration,
      transcript: lines[j]!.text,
      wer: 0,
      mismatch: [],
      wordsPerSec: 8 / duration,
      pitchSemitonesSd: 2,
      longestPause: 0.25,
      score: 5 - i,
      drawl: {
        maxStretchMid: 1,
        maxStretchEnd: 1,
        issues: i === 1 ? ["Long pause after the opening question."] : [],
      },
      effort: { ...ref, tailF0Hz: 134, issues: [] },
      lineIssues: [],
      health: { peakDbfs: -1, noiseFloorDbfs: -70, sampleRate: 24000, issues: [] },
      pass: i !== 1,
    }));
    return { lineIds: [line.id], takes, selected: takes[0]!.id, replacement: false };
  });
  const content = {
    scriptId: script.current!.id,
    buildId: crypto.randomUUID(),
    ref,
    peaks,
    voice,
    pronunciations: [],
    lines: clips,
    tracks,
    duration: 30,
  };
  const step = project.steps[5]!;
  Object.assign(step, {
    state: "awaiting_review",
    runnable: true,
    version: 3,
    versionCount: 1,
    current: { ...script.current, modelUsed: "Aiden", id: crypto.randomUUID(), content },
  });
  return { project, step, content };
}

export async function prepare(page: Page, project: ReturnType<typeof scriptProject>) {
  await setup(page, project);
  await page.route("**/workspaces/current/voice", (r) =>
    r.fulfill({ json: { voice, pronunciations: [], profile: null } }),
  );
  const wav = Buffer.alloc(44 + 8000 * 2 * 30);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  await page.route("**/voice/audio/**", (r) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(r.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0);
    const end = Math.min(Number(range?.[2] || wav.length - 1), wav.length - 1);
    return r.fulfill({
      status: range ? 206 : 200,
      contentType: "audio/wav",
      headers: {
        "Accept-Ranges": "bytes",
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${wav.length}` } : {}),
      },
      body: wav.subarray(start, end + 1),
    });
  });
}
export default async function stub(page: Page) {
  await prepare(page, fixture().project);
}
