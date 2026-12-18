import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTool } from "../src/runners/python";
import {
  narrationSchema,
  speechContentSchema,
  speechLines,
  type NarrationJob,
  type SpeechJob,
} from "@animatrix/shared";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  QUEUE_PREFIX,
  voicePreviewResultSchema,
  type TtsJobData,
  type VoicePreviewBody,
} from "@animatrix/shared";
import { encodeWav } from "@animatrix/tts";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GPU_LOCK_KEY, GpuBusy, withGpuLock } from "../src/gpu-lock";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";

/**
 * A stand-in for the Qwen3-TTS service. Like the real one with a fixed seed, the same text,
 * voice and seed always give the same audio; a different seed gives different audio.
 */
const requests: string[] = [];
const unloads: string[] = [];
function ttsService(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  requests.push(url);
  if (url.endsWith("/api/ps"))
    return Promise.resolve(Response.json({ models: [{ model: "granite4.2:3b" }] }));
  if (url.endsWith(":11434/api/generate")) {
    unloads.push(init?.body as string);
    return Promise.resolve(Response.json({ done: true }));
  }
  if (url.endsWith("/api/generate")) {
    const body = JSON.parse(init?.body as string) as {
      text: string;
      speaker: string;
      seed: number;
    };
    const id = createHash("sha1").update(JSON.stringify(body)).digest("hex").slice(0, 12);
    return Promise.resolve(Response.json({ id, status: "done", result: { id } }));
  }
  const gen = /\/api\/audio\/([0-9a-f]+)/.exec(url)?.[1];
  if (gen) {
    // "Audio" derived from the request: deterministic noise seeded by the generation id.
    let s = parseInt(gen.slice(0, 8), 16);
    const pcm = Buffer.alloc(24_000 * 2);
    for (let i = 0; i < 24_000; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      pcm.writeInt16LE(((s >>> 16) & 0x7fff) - 0x4000, i * 2);
    }
    return Promise.resolve(new Response(encodeWav(pcm, 24_000)));
  }
  return Promise.resolve(new Response("not found", { status: 404 }));
}

describe("voice previews on the tts queue (F05-T02)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<TtsJobData | NarrationJob | SpeechJob>;
  let dataDir: string;
  let native = false;
  let nativeResult: ReturnType<typeof narrationSchema.parse> | undefined;
  const counts: number[] = [];
  const reused: number[] = [];
  const tool: typeof runTool = async (name, input, options) => {
    if (name === "video_studio" && "groups" in input && nativeResult) {
      expect(input).toMatchObject({
        format: "short",
        takeCount: 5,
        speaker: "aiden",
        redo: false,
        previousTakes: 0,
      });
      expect(input.groups[0]!.lines.map((l) => l.id)).toEqual(nativeResult.lines.map((l) => l.id));
      const { ref, tracks, lines, peaks, duration } = nativeResult;
      return { ref, tracks, master: { lines, peaks, duration } } as Awaited<
        ReturnType<typeof runTool<typeof name>>
      >;
    }
    if (name === "voice_qc" && "takes" in input) {
      counts.push(input.takes.length);
      return {
        takes: input.takes.map((take, i) => ({
          id: take.id,
          transcript: "The sun",
          wer: i ? 0 : 0.02,
          mismatch: i ? [] : ["sun:son"],
          duration: 1,
          wordsPerSec: 2,
          pitchSemitonesSd: 2,
          longestPause: 0.2,
          score: i ? 1 : 10,
          drawl: { maxStretchMid: 1, maxStretchEnd: 1, issues: [] },
          effort: { f0Hz: 110, tailF0Hz: 110, levelDb: -18, tiltDb: -10, issues: [] },
          lineIssues: [],
          health: { peakDbfs: -1, noiseFloorDbfs: -70, sampleRate: 24000, issues: [] },
          pass: true,
        })),
      } as Awaited<ReturnType<typeof runTool<typeof name>>>;
    }
    if (name === "voice_build" && "paragraphs" in input) {
      const lines = input.paragraphs.flatMap((p) => p.lines);
      reused.push(lines.filter((l) => l.reuse).length);
      return {
        lines: lines.map((l, i) => ({
          id: l.id,
          para: "a",
          file: "test.wav",
          start: i,
          duration: 1,
          warnings: [],
          words: [],
        })),
        duration: 2,
        peaks: [],
        wav: "test.wav",
        mp3: "test.mp3",
      } as Awaited<ReturnType<typeof runTool<typeof name>>>;
    }
    return runTool(name, input, options);
  };
  let events: QueueEvents;
  let connection: Redis;
  let providerId: string;

  beforeAll(async () => {
    [pg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:17-alpine").start(),
      new GenericContainer("redis:7-alpine").withExposedPorts(6379).start(),
    ]);
    execFileSync("bun", ["x", "prisma", "migrate", "deploy"], {
      cwd: fileURLToPath(new URL("../../../packages/db", import.meta.url)),
      env: { ...process.env, DATABASE_URL: pg.getConnectionUri() },
      stdio: "pipe",
    });
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await db.workspace.create({ data: { id: WORKSPACE, name: "Local studio" } });
    providerId = (
      await db.providerCredential.create({
        data: { workspaceId: WORKSPACE, kind: "tts", provider: "qwenLocal", label: "Qwen3-TTS" },
      })
    ).id;
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    dataDir = await mkdtemp(join(tmpdir(), "animatrix-voice-"));
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-tts",
      heartbeatIntervalMs: 1_000,
      tts: {
        db,
        keyring: null,
        ttsUrl: "http://tts.test:8765",
        ollamaUrl: "http://ollama.test:11434",
        fetch: ttsService,
        tool,
        pipeline: {
          get voice2() {
            return native;
          },
          python: "python3",
          dataDir,
          dir: fileURLToPath(new URL("../../../services/pipeline-py", import.meta.url)),
        },
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue("tts", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("tts", { connection, prefix: QUEUE_PREFIX });
    await events.waitUntilReady();
  });

  afterAll(async () => {
    if (dataDir) await rm(dataDir, { recursive: true, force: true });
    await events?.close();
    await queue?.close();
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
  });

  it("F13-T04: rank a perfect take first, rebuild a pick and reuse the other line on a redo", async () => {
    const project = await db.project.create({
      data: {
        workspaceId: WORKSPACE,
        title: "Sun",
        slug: "sun",
        brief: { topic: "The Sun", format: "short" },
        steps: {
          create: [
            { kind: "script", state: "locked" },
            { kind: "voice", state: "queued" },
          ],
        },
      },
      include: { steps: true },
    });
    const stepId = project.steps.find((s) => s.kind === "voice")!.id;
    const lines = ["The sun.", "A star."].map((text) => ({
      id: randomUUID(),
      text,
      section: "Intro",
      job: "Ask",
      visual: "Sun",
      facts: [],
      surprise: false,
      transition: true,
      opens: "",
      closes: "",
    }));
    const script = await db.artefact.create({
      data: { stepId: project.steps.find((s) => s.kind === "script")!.id, kind: "script" },
    });
    const v = await db.artefactVersion.create({
      data: {
        artefactId: script.id,
        n: 1,
        createdBy: "user",
        content: { researchVersion: randomUUID(), lines },
      },
    });
    await db.artefact.update({ where: { id: script.id }, data: { currentVersionId: v.id } });
    async function run(request: NarrationJob["request"]) {
      const jobId = randomUUID();
      await db.step.update({ where: { id: stepId }, data: { state: "queued" } });
      await db.job.create({ data: { id: jobId, stepId, kind: "narration", queue: "tts" } });
      const job = await queue.add(
        "narration",
        {
          kind: "narration",
          jobId,
          workspaceId: WORKSPACE,
          stepId,
          projectId: project.id,
          request,
          voice:
            request.mode === "recording"
              ? { provider: "recording", voiceName: "My voice" }
              : {
                  providerId,
                  provider: "qwenLocal",
                  voiceId: "aiden",
                  voiceName: "Aiden",
                  settings: { speed: 1, style: "", seed: 7000 },
                },
          pronunciations: [],
        },
        { jobId },
      );
      await job.waitUntilFinished(events, 10000);
      const art = await db.artefact.findFirstOrThrow({
        where: { stepId },
        include: { currentVersion: true },
      });
      return narrationSchema.parse(art.currentVersion!.content);
    }
    const draft = await run({ mode: "generate", takes: 2 });
    expect(draft.ref.f0Hz).toBe(110);
    const first = draft.tracks[0]!;
    expect(first.selected).toBe(first.takes[1]!.id);
    const pick = await run({ mode: "pick", takeId: first.takes[0]!.id });
    expect(pick.tracks[0]!.selected).toBe(first.takes[0]!.id);
    const next = await run({ mode: "redo", lineId: lines[0]!.id, takes: 2 });
    expect(next.tracks[1]?.replacement).toBe(true);
    expect(counts).toEqual([2, 2]);
    expect(reused).toEqual([0, 0, 1]);
    nativeResult = draft;
    native = true;
    try {
      const batch = await run({ mode: "generate", takes: 5 });
      expect(batch.lines).toEqual(draft.lines);
      expect(counts).toEqual([2, 2]);
      expect(reused).toEqual([0, 0, 1]);
    } finally {
      native = false;
    }
    const recording = await run({ mode: "recording", recordingIds: [randomUUID()] });
    expect(recording.voice.provider).toBe("recording");
    expect(recording.tracks.map((t) => t.lineIds)).toEqual(lines.map((l) => [l.id]));
  });
  async function preview(seed: number, settingsKey: string) {
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, queue: "tts", kind: "voice_preview" } });
    const input: VoicePreviewBody = {
      providerId,
      voiceId: "aiden",
      voiceName: "Aiden",
      settings: { speed: 1, style: "", seed },
    };
    const job = await queue.add(
      "voice_preview",
      {
        kind: "voice_preview",
        jobId,
        workspaceId: WORKSPACE,
        input,
        text: "Hello there.",
        settingsKey,
      },
      { jobId, attempts: 1 },
    );
    await job.waitUntilFinished(events, 20_000);
    const row = await db.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.state).toBe("succeeded");
    const result = voicePreviewResultSchema.parse(row.result);
    const saved = await db.voicePreview.findUniqueOrThrow({ where: { id: result.previewId } });
    return createHash("sha256").update(saved.audio).digest("hex");
  }

  it("same text, voice and seed on local Qwen give an identical audio hash", async () => {
    const first = await preview(1234, "a".repeat(64));
    const second = await preview(1234, "b".repeat(64));
    const other = await preview(77, "c".repeat(64));
    expect(second).toBe(first);
    expect(other).not.toBe(first);
    // The GPU was freed of language models before each local synthesis (F04-T19).
    expect(unloads).toContain(JSON.stringify({ model: "granite4.2:3b", keep_alive: 0 }));
    expect(requests.some((u) => u.startsWith("http://tts.test:8765/api/generate"))).toBe(true);
    expect(await connection.get(GPU_LOCK_KEY)).toBeNull();
  });

  it("F23-T03: the GPU lock lets one job hold the card at a time", async () => {
    let release!: () => void;
    const holding = withGpuLock(
      connection,
      "render-1",
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    await expect.poll(() => connection.get(GPU_LOCK_KEY)).toBe("render-1");
    await expect(
      withGpuLock(connection, "tts-1", () => Promise.resolve(), { waitMs: 300, pollMs: 50 }),
    ).rejects.toBeInstanceOf(GpuBusy);
    const order: string[] = [];
    const waiting = withGpuLock(
      connection,
      "tts-2",
      () => {
        order.push("tts-2");
        return Promise.resolve();
      },
      { pollMs: 50 },
    );
    order.push("render-1 done");
    release();
    await holding;
    await waiting;
    expect(order).toEqual(["render-1 done", "tts-2"]);
    expect(await connection.get(GPU_LOCK_KEY)).toBeNull();
  });

  it("Text to speech: voices standalone text with takes and checks, then redoes one line", async () => {
    const before = counts.length;
    const text = "Light is fast. It still takes time.";
    const lines = speechLines(text, randomUUID);
    const speech = await db.speech.create({
      data: {
        workspaceId: WORKSPACE,
        title: "Light is fast",
        text,
        content: { textId: randomUUID(), lines, pace: "short", takes: 2, narration: null },
      },
    });
    async function run(request: SpeechJob["request"]) {
      const jobId = randomUUID();
      await db.job.create({ data: { id: jobId, speechId: speech.id, kind: "speech", queue: "tts" } }); // prettier-ignore
      const job = await queue.add(
        "speech",
        {
          kind: "speech",
          jobId,
          workspaceId: WORKSPACE,
          speechId: speech.id,
          request,
          voice: {
            providerId,
            provider: "qwenLocal",
            voiceId: "aiden",
            voiceName: "Aiden",
            settings: { speed: 1, style: "", seed: 7000 },
          },
          pronunciations: [],
        },
        { jobId },
      );
      await job.waitUntilFinished(events, 10000);
      expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).state).toBe("succeeded");
      const row = await db.speech.findUniqueOrThrow({ where: { id: speech.id } });
      return speechContentSchema.parse(row.content).narration!;
    }
    const audio = await run({ mode: "generate", takes: 2 });
    // Both sentences fit one paragraph: one track, two takes, the cleaner one kept.
    expect(audio.tracks).toHaveLength(1);
    expect(audio.tracks[0]!.lineIds).toEqual(lines.map((l) => l.id));
    expect(audio.voice).toMatchObject({ voiceName: "Aiden" });
    expect(audio.lines.map((l) => l.id)).toEqual(lines.map((l) => l.id));
    const redone = await run({ mode: "redo", lineId: lines[1]!.id, takes: 2 });
    expect(redone.tracks.at(-1)).toMatchObject({ replacement: true, lineIds: [lines[1]!.id] });
    expect(counts.slice(before)).toEqual([2, 2]);
    expect(reused.at(-1)).toBe(1);
  });
});
