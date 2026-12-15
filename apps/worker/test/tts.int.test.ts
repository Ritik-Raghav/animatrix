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
  let queue: Queue<TtsJobData>;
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
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue("tts", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("tts", { connection, prefix: QUEUE_PREFIX });
    await events.waitUntilReady();
  });

  afterAll(async () => {
    await events?.close();
    await queue?.close();
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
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
});
