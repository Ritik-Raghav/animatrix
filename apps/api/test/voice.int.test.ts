import { createPrismaClient, type Database } from "@animatrix/db";
import { voiceSetupSchema, type TtsJobData } from "@animatrix/shared";
import { encodeWav } from "@animatrix/tts";
import { createKeyring } from "@animatrix/ai/secrets";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace } from "../src/modules/ai/workspace";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current";
const keyring = createKeyring(Buffer.alloc(32, 7).toString("base64"));

/** A spoken-like tone: 130 Hz with harmonics, at 44.1 kHz. */
function clip(seconds: number): Buffer {
  const rate = 44_100;
  const pcm = Buffer.alloc(Math.round(rate * seconds) * 2);
  for (let i = 0; i < pcm.length / 2; i++) {
    let v = 0;
    for (let h = 1; h <= 6; h++) v += Math.sin((2 * Math.PI * 130 * h * i) / rate) / h;
    pcm.writeInt16LE(Math.round(v * 0.15 * 32767), i * 2);
  }
  return encodeWav(pcm, rate);
}

describe("voice API against real Postgres (F05)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  const enqueued: TtsJobData[] = [];
  let ttsUp = true;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
  });

  beforeEach(async () => {
    await db.providerCredential.deleteMany();
    await db.job.deleteMany();
    await db.workspace.updateMany({ data: { profile: {} } });
    enqueued.length = 0;
    ttsUp = true;
  });

  const server = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      voice: {
        db,
        keyring,
        ttsUrl: "http://127.0.0.1:8765",
        fetch: (input) => {
          if (!ttsUp) return Promise.reject(new TypeError("fetch failed"));
          const url =
            typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          if (url.endsWith("/api/status"))
            return Promise.resolve(Response.json({ state: "ready" }));
          return Promise.resolve(
            Response.json({ voices: [{ id: "aiden", name: "Aiden", description: "Clear" }] }),
          );
        },
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
      },
    });

  async function connectQwen(app: ReturnType<typeof server>) {
    const res = await request(app).post(`${W}/voice/providers`).send({ provider: "qwenLocal" });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it("F05-T03: a stopped TTS service gives a clear error and a Start TTS service hint", async () => {
    const app = server();
    const id = await connectQwen(app);
    ttsUp = false;
    const res = await request(app).post(`${W}/voice/providers/${id}/test`).expect(200);
    expect(res.body).toMatchObject({
      status: "unreachable",
      error: "The TTS service isn't running at http://127.0.0.1:8765.",
      hint: expect.stringMatching(/^Start TTS service/),
    });
    ttsUp = true;
    const ok = await request(app).post(`${W}/voice/providers/${id}/test`).expect(200);
    expect(ok.body).toMatchObject({ status: "connected", voices: 1 });
    const voices = await request(app).get(`${W}/voice/providers/${id}/voices`).expect(200);
    expect(voices.body.voices).toEqual([
      { id: "aiden", name: "Aiden", description: "Clear", category: null },
    ]);
  });

  it("stores keys sealed and refuses a second connection to the same provider", async () => {
    const app = server();
    const res = await request(app)
      .post(`${W}/voice/providers`)
      .send({ provider: "elevenlabs", apiKey: "xi-secret-key-1234" })
      .expect(201);
    expect(res.body).toMatchObject({ keyHint: "1234", provider: "elevenlabs" });
    const row = await db.providerCredential.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.kind).toBe("tts");
    expect(Buffer.from(row.ciphertext!).toString()).not.toContain("xi-secret");
    await request(app)
      .post(`${W}/voice/providers`)
      .send({ provider: "elevenlabs", apiKey: "xi-other-key-9999" })
      .expect(409);
    await request(app).post(`${W}/voice/providers`).send({ provider: "openaiTts" }).expect(422);
    // Voice credentials stay out of the language-model list.
    const llm = await request(app).get(`${W}/voice/providers`).expect(200);
    expect(llm.body.providers).toHaveLength(1);
  });

  it("F05-T05: measures a voice profile from a clip and rejects one under 5 s", async () => {
    const app = server();
    const short = await request(app)
      .post(`${W}/voice/profile?name=short.wav`)
      .set("content-type", "audio/wav")
      .send(clip(3))
      .expect(422);
    expect(short.body.detail).toMatch(/at least 5 seconds/);

    const res = await request(app)
      .post(`${W}/voice/profile?name=reference.wav`)
      .set("content-type", "audio/wav")
      .send(clip(6))
      .expect(200);
    const setup = voiceSetupSchema.parse(res.body);
    expect(setup.profile).toMatchObject({ fileName: "reference.wav", durationSec: 6 });
    expect(setup.profile!.medianPitchHz).toBeGreaterThan(125);
    expect(setup.profile!.medianPitchHz).toBeLessThan(135);
    expect(setup.profile!.loudnessLufs).toBeLessThan(0);
    // Stored: a fresh read returns it.
    const again = await request(app).get(`${W}/voice`).expect(200);
    expect(again.body.profile.fileName).toBe("reference.wav");

    await request(app)
      .post(`${W}/voice/profile`)
      .set("content-type", "audio/wav")
      .send(Buffer.from("not audio at all"))
      .expect(422);
  });

  it("saves the dictionary once per word and the default voice", async () => {
    const app = server();
    const dupes = await request(app)
      .put(`${W}/voice/pronunciations`)
      .send({
        entries: [
          { word: "Pole", spoken: "pohl" },
          { word: "pole", spoken: "poll" },
        ],
      })
      .expect(422);
    expect(dupes.body.errors).toEqual([
      { path: "entries.1.word", message: '"pole" is already listed.' },
    ]);
    await request(app)
      .put(`${W}/voice/pronunciations`)
      .send({ entries: [{ word: "Olbers", spoken: "OL-bers" }] })
      .expect(200);

    const id = await connectQwen(app);
    const settings = { speed: 1.05, style: "steady, full speaking voice", seed: 99 };
    const saved = await request(app)
      .put(`${W}/voice/default`)
      .send({ providerId: id, voiceId: "aiden", voiceName: "Aiden", settings })
      .expect(200);
    expect(saved.body.voice).toEqual({
      providerId: id,
      provider: "qwenLocal",
      voiceId: "aiden",
      voiceName: "Aiden",
      settings,
    });
    expect(saved.body.pronunciations).toEqual([{ word: "Olbers", spoken: "OL-bers" }]);

    // Removing the provider clears a default voice that used it.
    await request(app).delete(`${W}/voice/providers/${id}`).expect(204);
    expect((await request(app).get(`${W}/voice`).expect(200)).body.voice).toBeNull();
  });

  it("queues a preview, then serves the same request from the cache", async () => {
    const app = server();
    const id = await connectQwen(app);
    await request(app)
      .put(`${W}/voice/pronunciations`)
      .send({ entries: [{ word: "Sun", spoken: "Sunn" }] })
      .expect(200);
    const body = {
      providerId: id,
      voiceId: "aiden",
      voiceName: "Aiden",
      settings: { speed: 1, style: "", seed: 1234 },
    };
    const queued = await request(app).post(`${W}/voice/previews`).send(body).expect(202);
    expect(enqueued).toHaveLength(1);
    const job = enqueued[0]!;
    if (job.kind !== "voice_preview") throw new Error("Expected a voice preview job");
    expect(job).toMatchObject({ kind: "voice_preview", jobId: queued.body.jobId, input: body });
    expect(job.text).toMatch(/^Every second, the Sunn turns/);

    // What the worker stores when it finishes.
    const wav = encodeWav(Buffer.alloc(48_000 * 2), 48_000);
    const preview = await db.voicePreview.create({
      data: {
        workspaceId: job.workspaceId,
        providerCredentialId: id,
        voiceId: "aiden",
        settingsKey: job.settingsKey,
        audio: new Uint8Array(wav),
        durationSec: 1,
      },
    });
    const cached = await request(app).post(`${W}/voice/previews`).send(body).expect(200);
    expect(cached.body).toEqual({
      previewId: preview.id,
      durationSec: 1,
      voiceId: "aiden",
      voiceName: "Aiden",
    });
    expect(enqueued).toHaveLength(1);
    const audio = await request(app).get(`/api/v1/voice/previews/${preview.id}`).expect(200);
    expect(audio.headers["content-type"]).toBe("audio/wav");
    expect(Buffer.from(audio.body as Buffer).equals(wav)).toBe(true);

    await request(app)
      .post(`${W}/voice/previews`)
      .send({ ...body, text: "Can stars go dark?" })
      .expect(202);
    // A different seed is a different preview.
    await request(app)
      .post(`${W}/voice/previews`)
      .send({ ...body, settings: { ...body.settings, seed: 5 } })
      .expect(202);
  });

  it("isn't there in demo mode, apart from the registry", async () => {
    const demo = createApp({
      logger: silentLogger,
      version: "test",
      mode: "demo",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      voice: {
        db,
        keyring: null,
        ttsUrl: "http://127.0.0.1:8765",
        enqueue: () => Promise.resolve(),
      },
    });
    await request(demo).get("/api/v1/voice/registry").expect(200);
    await request(demo).get(`${W}/voice`).expect(404);
  });
});
