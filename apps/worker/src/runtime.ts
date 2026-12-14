import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import { QUEUE_PREFIX, type QueueName } from "@animatrix/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import type { Logger } from "pino";
import { startHeartbeat } from "./heartbeat";
import { createSystemProcessor } from "./queues/system";

export interface StartWorkerOptions {
  redisUrl: string;
  logger: Logger;
  version: string;
  workerId?: string;
  heartbeatIntervalMs?: number;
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
}: StartWorkerOptions): Promise<RunningWorker> {
  // BullMQ needs `maxRetriesPerRequest: null` on its blocking connection.
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on("error", (err) => logger.warn({ err: err.message }, "redis connection error"));

  const queues: QueueName[] = ["system"];
  const system = new Worker("system", createSystemProcessor(workerId), {
    connection,
    prefix: QUEUE_PREFIX,
    concurrency: 4,
  });
  system.on("completed", (job) => logger.info({ jobId: job.id, queue: "system" }, "job completed"));
  system.on("failed", (job, err) =>
    logger.error({ jobId: job?.id, queue: "system", err: err.message }, "job failed"),
  );
  await system.waitUntilReady();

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
      await system.close();
      await heartbeat.stop();
      await connection.quit();
    },
  };
}
