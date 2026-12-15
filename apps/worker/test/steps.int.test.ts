import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { AdapterOptions, LlmAdapter, LlmProviderId } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  eventsChannel,
  initialStates,
  pitchesContentSchema,
  QUEUE_PREFIX,
  STEP_KINDS,
  type LlmJobData,
} from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";
const pitch = (n: number) => ({
  title: `Pitch ${n}`,
  hook: "A hook.",
  journey: ["One", "Two", "Three"],
  surprises: ["A surprise"],
  reveal: "A reveal.",
});

/** A model that writes as many pitches as it's asked for, after `delayMs`. */
let delayMs = 0;
let lastPrompt = "";
const writer = (provider: LlmProviderId, _options: AdapterOptions = {}): LlmAdapter =>
  ({
    provider,
    generateStructured: async (req: { messages: { content: string }[] }) => {
      lastPrompt = req.messages.map((m) => m.content).join("\n");
      const count = Number(/Write (\d+) distinct pitches/.exec(lastPrompt)?.[1] ?? 1);
      await new Promise((r) => setTimeout(r, delayMs));
      return {
        data: { pitches: Array.from({ length: count }, (_, i) => pitch(i + 1)) },
        usage: { inputTokens: 300, outputTokens: 900 },
        model: "granite4.2:3b",
        repaired: false,
      };
    },
  }) as unknown as LlmAdapter;

describe("pipeline steps on the llm queue (M3a, F08)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<LlmJobData>;
  let events: QueueEvents;
  let connection: Redis;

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
    const provider = await db.providerCredential.create({
      data: { workspaceId: WORKSPACE, kind: "llm", provider: "ollama", label: "Ollama" },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: WORKSPACE,
        stage: "pitches",
        providerCredentialId: provider.id,
        model: "granite4.2:3b",
        fallbackOrder: 0,
      },
    });
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-steps",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: writer,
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

  /** What POST …/steps/pitches/run leaves behind: a queued step and a job row. */
  async function queued(title: string, note?: string) {
    const states = initialStates();
    const project = await db.project.create({
      data: {
        workspaceId: WORKSPACE,
        title,
        slug: randomUUID(),
        brief: { topic: title, hook: "Start with the cold.", format: "explainer" },
        steps: {
          create: STEP_KINDS.map((kind) => ({
            kind,
            state: kind === "pitches" ? "queued" : states[kind],
          })),
        },
      },
      include: { steps: true },
    });
    const step = project.steps.find((s) => s.kind === "pitches")!;
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId: step.id, queue: "llm", kind: "step_run" } });
    const job = await queue.add(
      "step_run",
      {
        kind: "step_run",
        jobId,
        workspaceId: WORKSPACE,
        projectId: project.id,
        stepId: step.id,
        step: "pitches",
        count: 4,
        ...(note ? { note } : {}),
      },
      { jobId, attempts: 1 },
    );
    return { project, step, jobId, job };
  }

  it("writes the pitches as a new version and waits for the creator", async () => {
    await db.project.create({
      data: { workspaceId: WORKSPACE, title: "Light Never Ages", slug: "light", brief: {} },
    });
    const { step, jobId, job } = await queued("Absolute zero", "More about lasers");
    await job.waitUntilFinished(events, 15_000);
    const after = await db.step.findUniqueOrThrow({
      where: { id: step.id },
      include: { artefacts: { include: { currentVersion: true } } },
    });
    expect(after.state).toBe("awaiting_review");
    const version = after.artefacts[0]!.currentVersion!;
    expect(version).toMatchObject({
      n: 1,
      createdBy: "ai",
      modelUsed: "granite4.2:3b",
      promptVersion: "pitches@1",
      note: "More about lasers",
    });
    expect(pitchesContentSchema.parse(version.content).pitches).toHaveLength(4);
    // The brief, the note and earlier videos all reach the model.
    expect(lastPrompt).toMatch(/Absolute zero/);
    expect(lastPrompt).toMatch(/Start with the cold\./);
    expect(lastPrompt).toMatch(/More about lasers/);
    expect(lastPrompt).toMatch(/Light Never Ages/);
    const row = await db.job.findUniqueOrThrow({
      where: { id: jobId },
      include: { usageRecords: true },
    });
    expect(row.state).toBe("succeeded");
    expect(row.usageRecords).toHaveLength(1);
    // The browser hears about it.
    const stream = await connection.xrange(eventsChannel(WORKSPACE), "-", "+");
    const states = stream.map(([, fields]) => (JSON.parse(fields[1]!) as { state?: string }).state);
    expect(states).toEqual(expect.arrayContaining(["running", "awaiting_review"]));
  });

  it("drops the result when the creator cancels while the model writes", async () => {
    delayMs = 1_500;
    const { step, jobId, job } = await queued("The Moon");
    await expect
      .poll(async () => (await db.step.findUniqueOrThrow({ where: { id: step.id } })).state, {
        timeout: 5_000,
      })
      .toBe("running");
    // What POST …/cancel does.
    await db.$transaction([
      db.step.update({
        where: { id: step.id },
        data: { state: "ready", version: { increment: 1 } },
      }),
      db.job.update({ where: { id: jobId }, data: { state: "cancelled", finishedAt: new Date() } }),
    ]);
    await job.waitUntilFinished(events, 15_000).catch(() => undefined);
    const after = await db.step.findUniqueOrThrow({
      where: { id: step.id },
      include: { artefacts: true },
    });
    expect(after.state).toBe("ready");
    expect(after.artefacts).toEqual([]);
    expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).state).toBe("cancelled");
    delayMs = 0;
  });
});
