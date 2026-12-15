import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { AdapterOptions, LlmAdapter, LlmProviderId, StructuredResult } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import { localJobProgressSchema, QUEUE_PREFIX, type LlmJobData } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";

/** A pull that streams progress, then either finishes, fails, or waits until aborted. */
let pullScript: "finish" | "error" | "hang" = "finish";

function ollamaPull(_input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const encoder = new TextEncoder();
  const line = (o: object) => encoder.encode(JSON.stringify(o) + "\n");
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(line({ status: "pulling manifest" }));
      controller.enqueue(
        line({
          status: "pulling 6a0746a1ec1a",
          digest: "sha256:6a07",
          total: 4_000,
          completed: 1_000,
        }),
      );
      if (pullScript === "hang") {
        await new Promise<void>((resolve) =>
          init?.signal?.addEventListener("abort", () => resolve()),
        );
        controller.error(new DOMException("aborted", "AbortError"));
        return;
      }
      if (pullScript === "error") {
        controller.enqueue(line({ error: "pull model manifest: file does not exist" }));
        controller.close();
        return;
      }
      controller.enqueue(
        line({
          status: "pulling 6a0746a1ec1a",
          digest: "sha256:6a07",
          total: 4_000,
          completed: 4_000,
        }),
      );
      controller.enqueue(line({ status: "verifying sha256 digest" }));
      controller.enqueue(line({ status: "success" }));
      controller.close();
    },
  });
  return Promise.resolve(new Response(stream));
}

/** A local model that follows the format and remembers the code at the start. */
const steadyModel = (provider: LlmProviderId, _options: AdapterOptions = {}): LlmAdapter =>
  ({
    provider,
    generateStructured: (req: { messages: { content: string }[] }) => {
      const prompt = req.messages[0]!.content;
      const code = prompt.match(/ORBIT-\d{4}/)?.[0];
      return Promise.resolve({
        data: code ? { code } : { title: "Salt", stops: ["Rivers", "Rocks", "Evaporation"] },
        usage: { inputTokens: 40, outputTokens: 60 },
        model: "granite4.2:8b",
        repaired: false,
      } satisfies StructuredResult<unknown>);
    },
  }) as unknown as LlmAdapter;

describe("download and check jobs on the llm queue (F04-T18, F04-T09)", () => {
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
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-local",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: steadyModel,
        fetch: ollamaPull,
        tickMs: 50,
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

  async function enqueue(
    data: Omit<Extract<LlmJobData, { kind: "pull_model" }>, "jobId" | "workspaceId">,
  ) {
    const jobId = randomUUID();
    await db.job.create({
      data: {
        id: jobId,
        queue: "llm",
        kind: data.kind,
        result: { model: data.model, phase: "queued" },
      },
    });
    const job = await queue.add(
      data.kind,
      { ...data, jobId, workspaceId: WORKSPACE },
      { jobId, attempts: 1 },
    );
    return { jobId, job };
  }

  it("downloads, then checks the model and records its speed", async () => {
    pullScript = "finish";
    const { jobId, job } = await enqueue({ kind: "pull_model", model: "granite4.2:8b" });
    await job.waitUntilFinished(events, 15_000);
    const row = await db.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.state).toBe("succeeded");
    const progress = localJobProgressSchema.parse(row.result);
    expect(progress).toMatchObject({
      phase: "done",
      completed: 4_000,
      total: 4_000,
      capability: { verdict: "ok", jsonPasses: 3, contextOk: true },
    });
    const saved = await db.modelCapability.findUniqueOrThrow({
      where: { provider_model: { provider: "ollama", model: "granite4.2:8b" } },
    });
    expect(saved).toMatchObject({
      tier: "supported",
      jsonPasses: 3,
      jsonTries: 3,
      contextOk: true,
    });
    expect(saved.tokensPerSec).toBeGreaterThan(0);
  });

  it("stops when the creator cancels mid-download", async () => {
    pullScript = "hang";
    const { jobId, job } = await enqueue({ kind: "pull_model", model: "gpt-oss:20b" });
    await expect
      .poll(async () => (await db.job.findUniqueOrThrow({ where: { id: jobId } })).progress, {
        timeout: 5_000,
      })
      .toBe(25);
    // What POST /jobs/:id/cancel does.
    await db.job.update({
      where: { id: jobId },
      data: { state: "cancelled", finishedAt: new Date() },
    });
    await job.waitUntilFinished(events, 10_000).catch(() => undefined);
    await expect
      .poll(
        async () =>
          localJobProgressSchema.parse(
            (await db.job.findUniqueOrThrow({ where: { id: jobId } })).result,
          ).phase,
        { timeout: 5_000 },
      )
      .toBe("cancelled");
    expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).state).toBe("cancelled");
  });

  it("reports Ollama's own error when a download fails", async () => {
    pullScript = "error";
    const { jobId, job } = await enqueue({ kind: "pull_model", model: "nemotron-3-nano:4b" });
    await job.waitUntilFinished(events, 10_000).catch(() => undefined);
    const row = await db.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(row.state).toBe("failed");
    expect(row.error).toMatchObject({
      code: "download",
      message: expect.stringMatching(/file does not exist/),
    });
  });
});
