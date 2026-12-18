import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  AuthError,
  RateLimitError,
  type AdapterOptions,
  type LlmAdapter,
  type LlmProviderId,
  type StructuredResult,
} from "@animatrix/ai";
import { createKeyring, sealSecret, secretContext } from "@animatrix/ai/secrets";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  QUEUE_PREFIX,
  samplePitchResultSchema,
  type LlmJobData,
  type PitchSet,
} from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";
const keyring = createKeyring(Buffer.alloc(32, 5).toString("base64"));
const PITCHES: PitchSet = {
  pitches: [
    {
      title: "Why the Night Is Dark",
      hook: "If the universe is infinite, every line of sight should end on a star.",
      journey: [
        "Olbers' question",
        "The speed of light",
        "The age of the stars",
        "An expanding universe",
        "The afterglow",
      ],
      surprises: ["The dark sky proves the universe had a beginning"],
      reveal: "Darkness is a message from the Big Bang.",
      progress: "A line of sight stretching outwards",
      ending: "Every dark night is a baby picture of the universe.",
      why: "Everyone has looked at the night sky.",
      factNotes: "Say 'about' for the age of the universe.",
    },
  ],
};

type Behaviour = (model: string, prompt: string) => Promise<StructuredResult<unknown>>;

describe("the llm queue against real Postgres and Redis (F04-T07, F04-T20)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<LlmJobData>;
  let events: QueueEvents;
  let connection: Redis;
  const behaviour: Partial<Record<LlmProviderId, Behaviour>> = {};
  const keysSeen: Partial<Record<LlmProviderId, string | undefined>> = {};

  const factory = (provider: LlmProviderId, options: AdapterOptions = {}): LlmAdapter => {
    keysSeen[provider] = options.apiKey;
    return {
      provider,
      listModels: () => Promise.resolve([]),
      testConnection: () => Promise.resolve({ latencyMs: 1, models: [] }),
      generateText: () => Promise.reject(new Error("not used")),
      generateStructured: <T>(req: {
        model: string;
        system?: string;
        messages: { content: string }[];
      }) =>
        behaviour[provider]!(req.model, `${req.system} ${req.messages[0]?.content}`) as Promise<
          StructuredResult<T>
        >,
    };
  };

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
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-llm",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: factory,
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue("llm", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("llm", { connection, prefix: QUEUE_PREFIX });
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

  beforeEach(async () => {
    await db.providerCredential.deleteMany();
    await db.job.deleteMany();
  });

  async function connect(provider: LlmProviderId, key?: string) {
    const id = randomUUID();
    await db.providerCredential.create({
      data: {
        id,
        workspaceId: WORKSPACE,
        kind: "llm",
        provider,
        label: provider,
        ...(key ? sealSecret(key, keyring, secretContext(WORKSPACE, id)) : {}),
      },
    });
    return id;
  }

  async function run(chain: { providerId: string; model: string }[], home = false) {
    await db.stageModelSetting.createMany({
      data: chain.map((link, fallbackOrder) => ({
        workspaceId: WORKSPACE,
        stage: "pitches" as const,
        providerCredentialId: link.providerId,
        model: link.model,
        fallbackOrder,
      })),
    });
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, queue: "llm", kind: "sample_pitch" } });
    const job = await queue.add(
      "sample_pitch",
      {
        kind: "sample_pitch",
        jobId,
        workspaceId: WORKSPACE,
        input: {
          topic: "Why is the sky dark at night?",
          format: "explainer",
          ...(home ? { count: 3 as const, template: "diagram" as const } : {}),
        },
      },
      { jobId, attempts: 1 },
    );
    const outcome = await job.waitUntilFinished(events, 15_000).then(
      (value: unknown) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    return { jobId, outcome, row: await db.job.findUniqueOrThrow({ where: { id: jobId } }) };
  }

  it("F20-T01: the Publishing kit model receives approved timing and saves a draft against the master", async () => {
    const providerId = await connect("ollama");
    await db.stageModelSetting.create({
      data: {
        workspaceId: WORKSPACE,
        stage: "publish",
        providerCredentialId: providerId,
        model: "test-local",
        fallbackOrder: 0,
      },
    });
    const { id: projectId } = await db.project.create({
      data: {
        workspaceId: WORKSPACE,
        slug: randomUUID(),
        title: "Sky",
        brief: { topic: "The sky" },
      },
    });
    const renderId = randomUUID();
    for (const kind of ["render", "timeline"] as const) {
      const s = await db.step.create({ data: { kind, projectId, state: "approved" } });
      const a = await db.artefact.create({ data: { kind, stepId: s.id } });
      const v = await db.artefactVersion.create({
        data: {
          id: kind === "render" ? renderId : randomUUID(),
          artefactId: a.id,
          n: 1,
          createdBy: "ai",
          content:
            kind === "render"
              ? {}
              : {
                  total: 5,
                  edits: { buildId: randomUUID() },
                  cues: [],
                  lines: [
                    {
                      id: "s01",
                      lineId: randomUUID(),
                      text: "Stars are distant.",
                      section: "Opening",
                      start: 1,
                      sourceStart: 1,
                      duration: 4,
                      words: [],
                    },
                  ],
                },
        },
      });
      await db.artefact.update({ where: { id: a.id }, data: { currentVersionId: v.id } });
    }
    const { id: stepId } = await db.step.create({
      data: { projectId, kind: "publish", state: "queued" },
    });
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId, queue: "llm", kind: "step_run" } });
    let prompt = "";
    behaviour.ollama = (model, text) => {
      prompt = text;
      const shape = { kind: "oval", points: [0, 0, 500, 500], fill: "#fede32" };
      const cover = {
        words: "So far",
        shapes: [shape, shape, shape],
        sky: "#102030",
        accent: "#514fab",
      };
      return Promise.resolve({
        model,
        usage: { inputTokens: 50, outputTokens: 200 },
        repaired: false,
        data: {
          titles: [1, 2, 3, 4, 5].map((i) => ({ title: "Title " + i, reason: "Short" })),
          intro: "How far?",
          chapters: [],
          numbers: [],
          hashtags: "#science",
          thumbnails: [cover, cover, cover],
        },
      });
    };
    const job = await queue.add(
      "step_run",
      { kind: "step_run", step: "publish", stepId, jobId, projectId, workspaceId: WORKSPACE },
      { jobId },
    );
    await job.waitUntilFinished(events, 15000);
    expect(prompt).toContain("Stars are distant.");
    const step = await db.step.findUniqueOrThrow({
      where: { id: stepId },
      include: { artefacts: { include: { currentVersion: true } } },
    });
    expect(step.state).toBe("awaiting_review");
    expect(step.artefacts[0]?.currentVersion?.content).toMatchObject({ renderId, titleIndex: 0 });
  });
  it("F08-T01: Home sends the topic, format and scene template and returns all three pitches", async () => {
    const providerId = await connect("ollama");
    let prompt = "";
    behaviour.ollama = (model, text) => {
      prompt = text;
      return Promise.resolve({
        model,
        usage: { inputTokens: 100, outputTokens: 500 },
        repaired: false,
        data: { pitches: [1, 2, 3].map((n) => ({ ...PITCHES.pitches[0], title: `Angle ${n}` })) },
      });
    };
    const { row } = await run([{ providerId, model: "test-local" }], true);
    expect(prompt).toContain("3 distinct pitches for a 10 to 14 minute landscape explainer");
    expect(prompt).toContain("Why is the sky dark at night?");
    expect(prompt).toContain("diagram built one piece at a time");
    const result = samplePitchResultSchema.parse(row.result);
    expect(result.pitches).toHaveLength(3);
    expect(result.warnings).toEqual([]);
  });

  it("falls back after a rate limit, records the model actually used and its cost", async () => {
    const openai = await connect("openai", "sk-openai-primary-1111");
    const claude = await connect("anthropic", "sk-ant-secondary-2222");
    behaviour.openai = () =>
      Promise.reject(new RateLimitError("Too many requests", "openai", 5_000));
    behaviour.anthropic = (model) =>
      Promise.resolve({
        data: PITCHES,
        usage: { inputTokens: 1_000, outputTokens: 500 },
        model,
        repaired: false,
      });

    const { jobId, outcome, row } = await run([
      { providerId: openai, model: "gpt-6.2-sol" },
      { providerId: claude, model: "claude-opus-5-5" },
    ]);
    expect(outcome.ok).toBe(true);
    const result = samplePitchResultSchema.parse(row.result);
    expect(row.state).toBe("succeeded");
    expect(result).toMatchObject({
      provider: "anthropic",
      model: "claude-opus-5-5",
      requestedModel: "claude-opus-5-5",
      costMicros: 14_000,
      warnings: [],
      promptVersion: "pitches@2",
    });
    expect(result.attempts).toEqual([
      {
        provider: "openai",
        model: "gpt-6.2-sol",
        error: "Too many requests",
        code: "rate_limited",
      },
    ]);
    expect(result.pitches[0]!.title).toBe("Why the Night Is Dark");
    // Each adapter got its own decrypted key.
    expect(keysSeen).toMatchObject({
      openai: "sk-openai-primary-1111",
      anthropic: "sk-ant-secondary-2222",
    });

    const usage = await db.usageRecord.findMany({ where: { jobId } });
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({
      provider: "anthropic",
      model: "claude-opus-5-5",
      inputTokens: 1_000,
      outputTokens: 500,
    });
    expect(usage[0]!.costMicros).toBe(14_000n);
  });

  it("stops at an auth error and says what to fix, without trying the fallback", async () => {
    const claude = await connect("anthropic", "sk-ant-wrong-3333");
    const ollama = await connect("ollama");
    let fallbackCalled = false;
    behaviour.anthropic = () => Promise.reject(new AuthError("invalid x-api-key", "anthropic"));
    behaviour.ollama = () => {
      fallbackCalled = true;
      return Promise.reject(new Error("should not run"));
    };
    const { outcome, row } = await run([
      { providerId: claude, model: "claude-sonnet-5-5" },
      { providerId: ollama, model: "qwen3:8b" },
    ]);
    expect(outcome.ok).toBe(false);
    expect(fallbackCalled).toBe(false);
    expect(row.state).toBe("failed");
    expect(row.error).toMatchObject({
      code: "auth",
      message: expect.stringMatching(/AI providers page/),
    });
  });

  it("reports every attempt when the whole chain fails", async () => {
    const ollama = await connect("ollama");
    behaviour.ollama = () => Promise.reject(new RateLimitError("busy", "ollama"));
    const { row } = await run([{ providerId: ollama, model: "qwen3:8b" }]);
    expect(row.state).toBe("failed");
    expect(row.error).toMatchObject({
      code: "all_failed",
      attempts: [{ provider: "ollama", code: "rate_limited" }],
    });
    expect(await db.usageRecord.count()).toBe(0);
  });

  it("flags a pitch that misses the requested shape instead of hiding it", async () => {
    const ollama = await connect("ollama");
    behaviour.ollama = (model) =>
      Promise.resolve({
        data: { pitches: [{ ...PITCHES.pitches[0]!, journey: ["Only one stop"] }] },
        usage: { inputTokens: 10, outputTokens: 20 },
        model,
        repaired: true,
      });
    const { row } = await run([{ providerId: ollama, model: "llama3.2:3b" }]);
    const result = samplePitchResultSchema.parse(row.result);
    expect(result).toMatchObject({
      costMicros: 0,
      repaired: true,
      warnings: ["Pitch 1 has 1 stop; 5 to 9 fit the length."],
    });
  });
});
