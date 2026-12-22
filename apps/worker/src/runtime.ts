import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import type { AdapterFactory } from "@animatrix/ai";
import type { Keyring } from "@animatrix/ai/secrets";
import type { Database } from "@animatrix/db";
import { QUEUE_PREFIX, type QueueName } from "@animatrix/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import type { Logger } from "pino";
import { redisPublisher } from "./events";
import { startHeartbeat } from "./heartbeat";
import { notifyingPublisher } from "./notifications";
import { createLlmProcessor } from "./queues/llm";
import { createSystemProcessor } from "./queues/system";
import { createTtsProcessor, type TtsProcessorDeps } from "./queues/tts";

/** What the `llm` queue needs. Without it the worker runs only the system queue. */
export interface LlmWorkerDeps {
  db: Database;
  keyring: Keyring | null;
  localUrls: { ollama: string; lmstudio: string };
  createAdapter?: AdapterFactory;
  fetch?: typeof fetch;
  /** Progress write interval for downloads and checks (tests shorten it). */
  tickMs?: number;
  /** Shared files and the renderer's Chrome, for Animation (F16). */
  files?: { dataDir: string; chrome: string | null; python?: string; pipelineDir?: string };
  /** How often a running step checks whether it was cancelled (tests shorten it). */
  cancelPollMs?: number;
}

export interface StartWorkerOptions {
  redisUrl: string;
  logger: Logger;
  version: string;
  workerId?: string;
  heartbeatIntervalMs?: number;
  llm?: LlmWorkerDeps;
  /** What the `tts` queue needs (F05). */
  tts?: Omit<TtsProcessorDeps, "logger" | "redis">;
}

export interface RunningWorker {
  id: string;
  stop: () => Promise<void>;
}

/** Starts every queue consumer this process runs, plus the heartbeat. */
export async function startWorker({
  redisUrl,
  logger,
  version,
  workerId = `${hostname()}-${process.pid}-${randomBytes(3).toString("hex")}`,
  heartbeatIntervalMs,
  llm,
  tts,
}: StartWorkerOptions): Promise<RunningWorker> {
  // BullMQ needs `maxRetriesPerRequest: null` on its blocking connection.
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on("error", (err) => logger.warn({ err: err.message }, "redis connection error"));

  // Plain commands (live events, the GPU lock) don't share BullMQ's blocking connection.
  const commands = llm || tts ? new Redis(redisUrl, { maxRetriesPerRequest: 2 }) : null;
  commands?.on("error", (err) => logger.warn({ err: err.message }, "redis connection error"));

  const queues: QueueName[] = ["system"];
  const workers: Worker[] = [];
  function consume(queue: QueueName, worker: Worker) {
    worker.on("completed", (job) => logger.info({ jobId: job.id, queue }, "job completed"));
    worker.on("failed", (job, err) =>
      logger.warn({ jobId: job?.id, queue, err: err.message }, "job failed"),
    );
    workers.push(worker);
  }
  consume(
    "system",
    new Worker("system", createSystemProcessor(workerId), {
      connection,
      prefix: QUEUE_PREFIX,
      concurrency: 4,
    }),
  );
  if (llm) {
    queues.push("llm");
    // Network-bound, so several at once (ARCHITECTURE.md section 8.1).
    consume(
      "llm",
      new Worker(
        "llm",
        createLlmProcessor({
          ...llm,
          logger,
          ...(commands
            ? { publish: notifyingPublisher(llm.db, redisPublisher(commands), logger) }
            : {}),
        }),
        {
          connection,
          prefix: QUEUE_PREFIX,
          concurrency: 8,
        },
      ),
    );
  }
  if (llm?.files && commands) {
    queues.push("render");
    consume(
      "render",
      new Worker(
        "render",
        createLlmProcessor({
          ...llm,
          logger,
          publish: notifyingPublisher(llm.db, redisPublisher(commands), logger),
          renderRedis: commands,
        }),
        { connection, prefix: QUEUE_PREFIX, concurrency: 1 },
      ),
    );
  }
  if (tts && commands) {
    queues.push("tts");
    // One at a time: local voices need the whole graphics card (section 8.1).
    consume(
      "tts",
      new Worker(
        "tts",
        createTtsProcessor({
          ...tts,
          publish: notifyingPublisher(tts.db, redisPublisher(commands), logger),
          logger,
          redis: commands,
        }),
        {
          connection,
          prefix: QUEUE_PREFIX,
          concurrency: 1,
        },
      ),
    );
  }
  await Promise.all(workers.map((w) => w.waitUntilReady()));

  const heartbeat = startHeartbeat(
    connection,
    {
      id: workerId,
      pid: process.pid,
      hostname: hostname(),
      version,
      queues,
      startedAt: new Date(),
    },
    logger,
    heartbeatIntervalMs,
  );
  logger.info({ workerId, queues }, "worker ready");

  return {
    id: workerId,
    stop: async () => {
      await Promise.all(workers.map((w) => w.close()));
      await heartbeat.stop();
      await commands?.quit();
      await connection.quit();
    },
  };
}
