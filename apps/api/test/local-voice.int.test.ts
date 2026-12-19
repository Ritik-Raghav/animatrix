import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hardware } from "@animatrix/ai/hardware";
import { createPrismaClient, type Database } from "@animatrix/db";
import { localVoiceViewSchema, type TtsJobData } from "@animatrix/shared";
import { writeRuntime } from "@animatrix/tts/runtime";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace } from "../src/modules/ai/workspace";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/voice/local";
const QWEN = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice";
const WHISPER = "openai/whisper-large-v3-turbo";
const RTX: Hardware = {
  gpu: { vendor: "nvidia", name: "NVIDIA GeForce RTX 3050 6GB Laptop GPU", vramMb: 6144, unified: false }, // prettier-ignore
  ramMb: 16_000,
  freeDiskMb: null,
};

describe("the local voice against real Postgres (AI providers → Voice)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let root: string;
  let hardware: Hardware = RTX;
  const enqueued: TtsJobData[] = [];
  const previousCache = process.env.HF_HUB_CACHE;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
    root = await mkdtemp(join(tmpdir(), "local-voice-"));
    process.env.HF_HUB_CACHE = join(root, "hub");
  });

  afterAll(async () => {
    process.env.HF_HUB_CACHE = previousCache;
    await db?.$disconnect();
    await pg?.stop();
    await rm(root, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await db.job.deleteMany();
    await rm(root, { recursive: true, force: true });
    await mkdir(root, { recursive: true });
    enqueued.length = 0;
    hardware = RTX;
    voiceServer = null;
  });

  let voiceServer: unknown = null;
  const server = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      voice: {
        db,
        keyring: null,
        ttsUrl: "http://127.0.0.1:8765",
        dataDir: join(root, "data"),
        ownPython: "python3",
        detectHardware: () => Promise.resolve(hardware),
        localInstaller: () => Promise.resolve({ uv: "uv", python: null }),
        localFreeMb: () => Promise.resolve(80_000),
        fetch: () =>
          voiceServer
            ? Promise.resolve(Response.json(voiceServer))
            : Promise.reject(new TypeError("fetch failed")),
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
      },
    });

  async function putModel(id: string) {
    const snapshot = join(root, "hub", `models--${id.replace("/", "--")}`, "snapshots", "main");
    await mkdir(snapshot, { recursive: true });
    await writeFile(join(snapshot, "config.json"), "{}");
  }

  it("checks this computer and installs on request, one install at a time", async () => {
    const app = server();
    await putModel(QWEN);
    const check = localVoiceViewSchema.parse((await request(app).get(W).expect(200)).body);
    expect(check).toMatchObject({
      verdict: "install",
      needGb: 9.2,
      environment: { installed: false, source: null },
      server: { running: false },
      connected: false,
      canUninstall: false,
      job: null,
    });
    expect(check.models.map((m) => [m.id, m.installed])).toEqual([[QWEN, true], [WHISPER, false]]); // prettier-ignore

    const started = localVoiceViewSchema.parse((await request(app).post(`${W}/install`).expect(202)).body); // prettier-ignore
    expect(started.job).toMatchObject({ state: "queued" });
    expect(enqueued).toEqual([expect.objectContaining({ kind: "voice_setup" })]);
    await request(app).post(`${W}/install`).expect(409);
    const cancelled = localVoiceViewSchema.parse((await request(app).post(`${W}/cancel`).expect(200)).body); // prettier-ignore
    expect(cancelled.job?.state).toBe("cancelled");
  });

  it("recommends a cloud voice on a computer that can't run it, and won't install there", async () => {
    hardware = { gpu: null, ramMb: 8_000, freeDiskMb: null };
    const app = server();
    const check = localVoiceViewSchema.parse((await request(app).get(W).expect(200)).body);
    expect(check.verdict).toBe("cloud");
    const refused = await request(app).post(`${W}/install`).expect(409);
    expect(refused.body.detail).toMatch(/NVIDIA graphics card/);
    expect(enqueued).toHaveLength(0);
  });

  it("in Docker, trusts the voice container's card and environment", async () => {
    hardware = { gpu: null, ramMb: 16_000, freeDiskMb: null };
    voiceServer = { state: "error", server: "animatrix", gpu: { name: "NVIDIA GeForce RTX 4090", vram_mb: 24_564 } }; // prettier-ignore
    const check = localVoiceViewSchema.parse((await request(server()).get(W).expect(200)).body);
    expect(check).toMatchObject({
      verdict: "install",
      needGb: 5.9,
      gpu: { name: "NVIDIA GeForce RTX 4090", vramMb: 24_564 },
      environment: { installed: true },
      server: { running: true },
    });
  });

  it("removes only what Animatrix installed", async () => {
    const app = server();
    await putModel(QWEN);
    await putModel(WHISPER);
    // Not installed by Animatrix: nothing to remove.
    await request(app).delete(W).expect(409);
    const python = join(root, "data/voice-runtime/env/bin/python");
    await mkdir(join(python, ".."), { recursive: true });
    await writeFile(python, "");
    await writeRuntime(join(root, "data"), { python, installedAt: "2026-12-18", downloaded: [WHISPER] }); // prettier-ignore
    const ready = localVoiceViewSchema.parse((await request(app).get(W).expect(200)).body);
    expect(ready).toMatchObject({ verdict: "ready", canUninstall: true, environment: { source: "managed" } }); // prettier-ignore

    const removed = localVoiceViewSchema.parse((await request(app).delete(W).expect(200)).body);
    expect(removed).toMatchObject({ canUninstall: false, environment: { installed: false } });
    expect(removed.models.map((m) => m.installed)).toEqual([true, false]);
    await expect(stat(join(root, "data/voice-runtime"))).rejects.toThrow();
  });
});
