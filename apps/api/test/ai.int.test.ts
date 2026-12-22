import { Writable } from "node:stream";
import {
  AuthError,
  ProviderUnavailable,
  type AdapterOptions,
  type LlmAdapter,
  type LlmProviderId,
} from "@animatrix/ai";
import { createKeyring as keyring } from "@animatrix/ai/secrets";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  connectionResultSchema,
  jobViewSchema,
  localRuntimesSchema,
  providerViewSchema,
  registrySchema,
  stageModelsSchema,
  type LlmJobData,
} from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AppDeps } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { ok } from "../src/test/helpers";
import { migrate } from "./migrate";

const SECRET = "sk-ant-api03-this-is-the-secret-value-WXYZ";
const KEK = Buffer.alloc(32, 3).toString("base64");
const W = "/api/v1/workspaces/current";

describe("AI providers API against real Postgres (F04)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let logs = "";
  const enqueued: LlmJobData[] = [];
  const seenKeys: (string | undefined)[] = [];
  let testResult: (
    provider: LlmProviderId,
  ) => Promise<Awaited<ReturnType<LlmAdapter["testConnection"]>>>;

  const fakeFactory = (provider: LlmProviderId, options: AdapterOptions = {}): LlmAdapter => {
    seenKeys.push(options.apiKey);
    return {
      provider,
      listModels: () => Promise.resolve([]),
      generateText: () => Promise.reject(new Error("not used")),
      generateStructured: () => Promise.reject(new Error("not used")),
      testConnection: () => testResult(provider),
    };
  };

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
    enqueued.length = 0;
    seenKeys.length = 0;
    logs = "";
    testResult = () => Promise.resolve({ latencyMs: 42, models: [{ id: "claude-opus-5-5" }] });
  });

  function app(overrides: Partial<AppDeps> = {}, ai: Partial<NonNullable<AppDeps["ai"]>> = {}) {
    const sink = new Writable({
      write(chunk: Buffer, _enc, done) {
        logs += chunk.toString();
        done();
      },
    });
    return createApp({
      logger: pino({ level: "trace" }, sink),
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      ai: {
        db,
        keyring: keyring(KEK),
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: fakeFactory,
        fetch: () => Promise.reject(new TypeError("fetch failed")),
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
        ...ai,
      },
      ...overrides,
    });
  }

  async function addClaude(server = app(), label?: string) {
    const res = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "anthropic", apiKey: SECRET, ...(label ? { label } : {}) });
    expect(res.status).toBe(201);
    return providerViewSchema.parse(res.body);
  }

  it("serves the allowlist", async () => {
    const res = await request(app()).get("/api/v1/registry");
    const registry = registrySchema.parse(res.body);
    expect(registry.providers.map((p) => p.id)).toEqual([
      "anthropic",
      "openai",
      "gemini",
      "ollama",
      "lmstudio",
      "claudeCode",
      "codex",
      "antigravity",
    ]);
  });

  it("F04-T21: host-only CLI accounts need no secrets and allow only listed models", async () => {
    const server = app({}, { keyring: null });
    await request(server).get(`${W}/cli`).set("Host", "example.org").expect(404);
    await request(server).get(`${W}/cli`).set("Origin", "https://example.org").expect(404);
    const status = await request(server).get(`${W}/cli`).expect(200);
    expect(status.body.providers).toHaveLength(3);
    await request(server)
      .post(`${W}/providers`)
      .send({ provider: "codex", apiKey: SECRET })
      .expect(422);
    await request(server)
      .post(`${W}/providers`)
      .send({ provider: "antigravity", baseUrl: "http://localhost" })
      .expect(422);
    const added = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "claudeCode" })
      .expect(201);
    const { id } = providerViewSchema.parse(added.body);
    await request(server).post(`/api/v1/providers/${id}/test`).expect(200);
    expect(seenKeys.every((k) => k === undefined)).toBe(true);
    const choose = (model: string) =>
      request(server)
        .put(`${W}/stage-models`)
        .send({ stages: { pitches: [{ providerId: id, model }] } });
    await choose("--help").expect(422);
    await choose("sonnet").expect(200);
    await request(server)
      .post(`${W}/sample-pitch`)
      .set("Host", "example.org")
      .send({ topic: "Tides" })
      .expect(404);
    await request(server).post(`${W}/sample-pitch`).send({ topic: "Tides" }).expect(202);
    expect(enqueued).toMatchObject([{ allowCli: true }]);
  });

  it("stores a key encrypted and never returns or logs it (F04-T05)", async () => {
    const server = app();
    const view = await addClaude(server);
    expect(view).toMatchObject({
      provider: "anthropic",
      label: "Claude",
      keyHint: "WXYZ",
      status: "untested",
    });

    const list = await request(server).get(`${W}/providers`);
    expect(JSON.stringify(list.body)).not.toContain(SECRET);
    expect(JSON.stringify(list.body)).not.toMatch(/ciphertext|authTag/);

    const row = await db.providerCredential.findUniqueOrThrow({ where: { id: view.id } });
    expect(Buffer.from(row.ciphertext!).toString("utf8")).not.toContain("secret-value");
    expect(row.keyVersion).toBe(1);

    // The test decrypts the key for the adapter and nowhere else.
    await request(server).post(`/api/v1/providers/${view.id}/test`).expect(200);
    expect(seenKeys).toEqual([SECRET]);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs).not.toContain(SECRET);
    expect(logs).not.toContain("secret-value");
  });

  it("validates what each provider needs", async () => {
    const server = app();
    const missing = await request(server).post(`${W}/providers`).send({ provider: "openai" });
    expect(missing.status).toBe(422);
    expect(missing.body.errors[0]).toMatchObject({ path: "apiKey" });

    const address = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "gemini", apiKey: "AIzaSyTest1234", baseUrl: "http://evil.test" });
    expect(address.status).toBe(422);

    const unknown = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "mistral", apiKey: "x".repeat(20) });
    expect(unknown.status).toBe(422);

    const local = await request(server).post(`${W}/providers`).send({ provider: "ollama" });
    expect(local.status).toBe(201);
    expect(local.body).toMatchObject({ keyHint: null, baseUrl: null, label: "Ollama" });
  });

  it("names a second connection and refuses a duplicate name", async () => {
    const server = app();
    await addClaude(server);
    expect((await addClaude(server)).label).toBe("Claude 2");
    const clash = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "anthropic", apiKey: SECRET, label: "Claude" });
    expect(clash.status).toBe(409);
  });

  it("refuses to store a key without an encryption key, but local providers still work", async () => {
    const server = app({}, { keyring: null });
    const res = await request(server)
      .post(`${W}/providers`)
      .send({ provider: "anthropic", apiKey: SECRET });
    expect(res.status).toBe(503);
    expect(res.body.detail).toMatch(/ANIMATRIX_KEK/);
    await request(server).post(`${W}/providers`).send({ provider: "lmstudio" }).expect(201);
  });

  it("records each test's outcome as the provider's status", async () => {
    const server = app();
    const view = await addClaude(server);
    const connected = connectionResultSchema.parse(
      (await request(server).post(`/api/v1/providers/${view.id}/test`)).body,
    );
    expect(connected).toMatchObject({ status: "connected", latencyMs: 42 });
    expect(connected.models[0]).toMatchObject({ id: "claude-opus-5-5", label: "Claude Opus 5.5" });
    expect(connected.models[0]!.tiers.script).toBe("recommended");

    testResult = () => Promise.reject(new AuthError("bad key", "anthropic"));
    const invalid = (await request(server).post(`/api/v1/providers/${view.id}/test`)).body;
    expect(invalid).toMatchObject({ status: "invalid", error: "The provider rejected this key." });
    const [row] = (await request(server).get(`${W}/providers`)).body.providers;
    expect(row).toMatchObject({
      status: "invalid",
      statusDetail: "The provider rejected this key.",
    });

    // A new key needs a new test.
    const patched = await request(server)
      .patch(`/api/v1/providers/${view.id}`)
      .send({ apiKey: "sk-ant-new-key-0000" });
    expect(patched.body).toMatchObject({ status: "untested", keyHint: "0000" });
  });

  it("explains an unreachable local runtime with a fix (F04-T08)", async () => {
    const server = app();
    const local = (await request(server).post(`${W}/providers`).send({ provider: "ollama" })).body;
    testResult = () =>
      Promise.reject(
        new ProviderUnavailable(
          "Ollama isn't running at http://localhost:11434.",
          "ollama",
          "Start Ollama.",
        ),
      );
    const res = (await request(server).post(`/api/v1/providers/${local.id}/test`)).body;
    expect(res).toMatchObject({ status: "unreachable", hint: "Start Ollama." });
  });

  it("finds no local runtime without saving anything (F04-T15)", async () => {
    const res = await request(app()).get(`${W}/local`);
    const { runtimes } = localRuntimesSchema.parse(res.body);
    expect(runtimes.map((r) => [r.provider, r.reachable])).toEqual([
      ["ollama", false],
      ["lmstudio", false],
    ]);
    expect(runtimes[0]!.hint).toMatch(/ollama serve/);
    expect(await db.providerCredential.count()).toBe(0);
  });

  it("hides providers and local detection in demo mode (F04-T16)", async () => {
    const demo = app({ mode: "demo" });
    await request(demo).get(`${W}/local`).expect(404);
    await request(demo).post(`${W}/providers`).send({ provider: "ollama" }).expect(404);
    await request(demo).get("/api/v1/registry").expect(200);
  });

  it("only accepts allowlisted models per stage (F04-T06)", async () => {
    const server = app();
    const claude = await addClaude(server);
    const ollama = (await request(server).post(`${W}/providers`).send({ provider: "ollama" })).body;

    const bad = await request(server)
      .put(`${W}/stage-models`)
      .send({ stages: { pitches: [{ providerId: claude.id, model: "claude-2" }] } });
    expect(bad.status).toBe(422);
    expect(bad.body.errors).toEqual([
      { path: "stages.pitches.0.model", message: "That model isn't on the supported list." },
    ]);

    const tooMany = await request(server)
      .put(`${W}/stage-models`)
      .send({
        stages: {
          script: Array.from({ length: 4 }, () => ({
            providerId: claude.id,
            model: "claude-opus-5-5",
          })),
        },
      });
    expect(tooMany.status).toBe(422);

    const good = await request(server)
      .put(`${W}/stage-models`)
      .send({
        stages: {
          scenes: [
            { providerId: claude.id, model: "claude-sonnet-5-5" },
            { providerId: ollama.id, model: "qwen3:8b" },
          ],
          styleframes: [{ providerId: ollama.id, model: "qwen3:8b" }],
          pitches: [
            { providerId: ollama.id, model: "qwen3:8b" },
            { providerId: claude.id, model: "claude-sonnet-5-5" },
          ],
        },
      });
    expect(good.status).toBe(200);
    const { stages } = stageModelsSchema.parse(good.body);
    expect(stages.pitches.map((l) => `${l.provider}/${l.model}`)).toEqual([
      "ollama/qwen3:8b",
      "anthropic/claude-sonnet-5-5",
    ]);
    expect(stages.script).toEqual([]);
    expect(stages.scenes.map((l) => l.model)).toEqual(["claude-sonnet-5-5", "qwen3:8b"]);
    expect(stages.styleframes.map((l) => l.model)).toEqual(["qwen3:8b"]);

    // Removing a provider removes it from every stage.
    await request(server).delete(`/api/v1/providers/${ollama.id}`).expect(204);
    const after = stageModelsSchema.parse((await request(server).get(`${W}/stage-models`)).body);
    expect(after.stages.pitches.map((l) => l.model)).toEqual(["claude-sonnet-5-5"]);
  });

  it("queues a sample pitch only once Pitches has a model", async () => {
    const server = app();
    const early = await request(server)
      .post(`${W}/sample-pitch`)
      .send({ topic: "Why is the sky dark?" });
    expect(early.status).toBe(409);

    const claude = await addClaude(server);
    await request(server)
      .put(`${W}/stage-models`)
      .send({ stages: { pitches: [{ providerId: claude.id, model: "claude-opus-5-5" }] } })
      .expect(200);
    const res = await request(server)
      .post(`${W}/sample-pitch`)
      .send({ topic: "  Why is the sky dark?  ", format: "short" });
    expect(res.status).toBe(202);
    expect(enqueued).toEqual([
      {
        kind: "sample_pitch",
        jobId: res.body.jobId,
        workspaceId: LOCAL_WORKSPACE.id,
        // Left out, the direction is what the studio always made (F06-T08).
        input: {
          topic: "Why is the sky dark?",
          format: "short",
          genre: "science",
          tone: "curious",
          length: "full",
        },
      },
    ]);
    const job = jobViewSchema.parse(
      (await request(server).get(`/api/v1/jobs/${res.body.jobId}`)).body,
    );
    expect(job).toMatchObject({ state: "queued", kind: "sample_pitch", result: null });
    await request(server).get("/api/v1/jobs/not-a-uuid").expect(404);
  });

  it("marks the job failed when the queue can't take it", async () => {
    const server = app({}, { enqueue: () => Promise.reject(new Error("redis down")) });
    const claude = await addClaude(server);
    await request(server)
      .put(`${W}/stage-models`)
      .send({ stages: { pitches: [{ providerId: claude.id, model: "claude-opus-5-5" }] } });
    const res = await request(server).post(`${W}/sample-pitch`).send({ topic: "Black holes" });
    expect(res.status).toBe(503);
    const job = await db.job.findFirstOrThrow();
    expect(job.state).toBe("failed");
  });

  it("404s other workspaces and unknown providers", async () => {
    const server = app();
    await request(server)
      .get("/api/v1/workspaces/0190aaaa-0000-7000-8000-000000000000/providers")
      .expect(404);
    await request(server)
      .post("/api/v1/providers/0190aaaa-0000-7000-8000-000000000000/test")
      .expect(404);
    await request(server).delete("/api/v1/providers/nope").expect(404);
  });
});
