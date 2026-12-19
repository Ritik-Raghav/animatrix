import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  speechContentSchema,
  speechListSchema,
  speechViewSchema,
  type SpeechJob,
} from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/speech";
const TEXT = "Light is fast. It still takes eight minutes to reach us.";

describe("standalone text to speech against real Postgres (Text to speech section)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let dataDir: string;
  const enqueued: SpeechJob[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
    dataDir = await mkdtemp(join(tmpdir(), "animatrix-speech-"));
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
    await rm(dataDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await db.job.deleteMany();
    await db.speech.deleteMany();
    await db.providerCredential.deleteMany();
    await db.workspace.update({ where: { id: LOCAL_WORKSPACE.id }, data: { profile: {} } });
    enqueued.length = 0;
  });

  const app = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      projects: {
        db,
        storage: new LocalStorage(dataDir),
        events: memoryEventBus(),
        enqueue: () => Promise.resolve(),
        enqueueSpeech: (job) => {
          enqueued.push(job);
          return Promise.resolve();
        },
      },
    });

  async function saveVoice() {
    const provider = await db.providerCredential.create({
      data: { workspaceId: LOCAL_WORKSPACE.id, kind: "tts", provider: "qwenLocal", label: "Qwen" },
    });
    const voice = {
      providerId: provider.id,
      provider: "qwenLocal",
      voiceId: "aiden",
      voiceName: "Aiden",
      settings: { speed: 1, style: "", seed: 1234 },
    };
    await db.workspace.update({
      where: { id: LOCAL_WORKSPACE.id },
      data: { profile: { voice, pronunciations: [{ word: "Qwen", spoken: "chwen" }] } },
    });
    return voice;
  }

  it("needs a saved default voice before it starts", async () => {
    const res = await request(app()).post(W).send({ text: TEXT });
    expect(res.status).toBe(409);
    expect(res.body.detail).toMatch(/default voice/);
    expect(await db.speech.count()).toBe(0);
  });

  it("splits the text into lines, queues the voice with the dictionary, one job at a time", async () => {
    const voice = await saveVoice();
    const server = app();
    const res = await request(server).post(W).send({ text: TEXT, pace: "short", takes: 2 });
    expect(res.status).toBe(202);
    const speech = speechViewSchema.parse(res.body);
    expect(speech).toMatchObject({
      title: "Light is fast",
      pace: "short",
      takes: 2,
      audio: null,
      job: { state: "queued", lineId: null },
    });
    expect(speech.lines.map((l) => l.text)).toEqual([
      "Light is fast.",
      "It still takes eight minutes to reach us.",
    ]);
    expect(enqueued).toEqual([
      expect.objectContaining({
        kind: "speech",
        speechId: speech.id,
        request: { mode: "generate", takes: 2 },
        voice,
        pronunciations: [{ word: "Qwen", spoken: "chwen" }],
      }),
    ]);
    expect((await request(server).post(`${W}/${speech.id}/generate`).send({})).status).toBe(409);
    const redo = await request(server).post(`${W}/${speech.id}/redo`).send({ lineId: speech.lines[0]!.id }); // prettier-ignore
    expect(redo.status).toBe(409);
    const cancelled = await request(server).post(`${W}/${speech.id}/cancel`).send({});
    expect(speechViewSchema.parse(cancelled.body).job?.state).toBe("cancelled");
    const list = speechListSchema.parse((await request(server).get(W)).body);
    expect(list.speeches.map((s) => s.id)).toEqual([speech.id]);
    const jobs = await request(server).get("/api/v1/jobs");
    expect(jobs.body.jobs[0]).toMatchObject({ kind: "speech", speech: { id: speech.id } });
  });

  it("serves the master, redoes a line and marks edited text out of date", async () => {
    const voice = await saveVoice();
    const server = app();
    const { id } = speechViewSchema.parse((await request(server).post(W).send({ text: TEXT })).body); // prettier-ignore
    await db.job.updateMany({ data: { state: "succeeded" } });
    const row = await db.speech.findUniqueOrThrow({ where: { id } });
    const content = speechContentSchema.parse(row.content);
    const [a, b] = content.lines;
    const buildId = randomUUID();
    const take = (pass: boolean) => ({
      id: randomUUID(),
      seed: 1,
      transcript: "",
      wer: 0,
      mismatch: [],
      duration: 1,
      wordsPerSec: 2.6,
      pitchSemitonesSd: 2,
      longestPause: 0.2,
      score: 1,
      drawl: { maxStretchMid: 1, maxStretchEnd: 1, issues: pass ? [] : ["drawl on “minutes”"] },
      effort: { f0Hz: 110, tailF0Hz: 110, levelDb: -18, tiltDb: -10, issues: [] },
      lineIssues: [],
      health: { peakDbfs: -1, noiseFloorDbfs: -70, sampleRate: 24000, issues: [] },
      pass,
    });
    const bad = take(false);
    await db.speech.update({
      where: { id },
      data: {
        content: {
          ...content,
          narration: {
            scriptId: content.textId,
            buildId,
            peaks: [0.1, 0.4],
            voice,
            pronunciations: [],
            ref: { f0Hz: 110, levelDb: -18, tiltDb: -10 },
            tracks: [{ lineIds: [a!.id, b!.id], replacement: false, selected: bad.id, takes: [bad] }], // prettier-ignore
            duration: 4.2,
            lines: [
              { id: a!.id, start: 0, duration: 1.2, warnings: [], words: [] },
              { id: b!.id, start: 1.5, duration: 2.7, warnings: [], words: [] },
            ],
          },
        },
      },
    });
    await mkdir(join(dataDir, "speech", id, buildId), { recursive: true });
    await writeFile(join(dataDir, "speech", id, buildId, "narration.mp3"), "ID3");
    const speech = speechViewSchema.parse((await request(server).get(`${W}/${id}`)).body);
    expect(speech.audio).toMatchObject({ duration: 4.2, mp3: `${W}/${id}/media/${buildId}/narration.mp3` }); // prettier-ignore
    expect(speech.lines.map((l) => l.start)).toEqual([0, 1.5]);
    expect(speech.lines[1]!.warnings).toEqual(["drawl on “minutes”"]);
    const mp3 = await request(server).get(`${W}/${id}/media/${buildId}/narration.mp3?download=1`);
    expect(mp3.headers["content-type"]).toBe("audio/mpeg");
    expect(mp3.headers["content-disposition"]).toContain("Light-is-fast.mp3");
    expect((await request(server).get(`${W}/${id}/media/${buildId}/secret.txt`)).status).toBe(404);

    const redo = await request(server).post(`${W}/${id}/redo`).send({ lineId: b!.id });
    expect(redo.status).toBe(202);
    expect(speechViewSchema.parse(redo.body).job).toMatchObject({ state: "queued", lineId: b!.id });
    expect(enqueued.at(-1)?.request).toEqual({ mode: "redo", lineId: b!.id, takes: 3 });
    await db.job.updateMany({ data: { state: "succeeded" } });

    const again = await request(server).post(`${W}/${id}/generate`).send({ text: "New words here." }); // prettier-ignore
    expect(again.status).toBe(202);
    const edited = speechViewSchema.parse(again.body);
    expect(edited).toMatchObject({ outOfDate: true, text: "New words here." });
    expect(edited.lines.map((l) => l.start)).toEqual([null]);
    await db.job.updateMany({ data: { state: "succeeded" } });
    const removed = await request(server).delete(`${W}/${id}`).expect(200);
    expect(removed.body.freedBytes).toBeGreaterThan(0);
    expect((await request(server).get(`${W}/${id}`)).status).toBe(404);
    expect(await db.speech.count({ where: { id } })).toBe(0);
    expect(await new LocalStorage(dataDir).exists(`speech/${id}`)).toBe(false);
  });
});
