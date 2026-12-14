import { QUEUE_PREFIX } from "@animatrix/shared";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { heartbeatKey } from "../src/heartbeat";
import { startWorker, type RunningWorker } from "../src/runtime";

describe("worker against real Redis", () => {
  let container: StartedTestContainer;
  let redisUrl: string;
  let redis: Redis;
  let worker: RunningWorker;

  beforeAll(async () => {
    container = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    redisUrl = `redis://${container.getHost()}:${container.getMappedPort(6379)}`;
    redis = new Redis(redisUrl);
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-int",
      heartbeatIntervalMs: 200,
    });
  });

  afterAll(async () => {
    await redis?.quit();
    await container?.stop();
  });

  it("processes a ping job end to end", async () => {
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue("system", { connection, prefix: QUEUE_PREFIX });
    const events = new QueueEvents("system", {
      connection: connection.duplicate(),
      prefix: QUEUE_PREFIX,
    });
    await events.waitUntilReady();

    const job = await queue.add("ping", { kind: "ping", message: "hello" });
    const result = await job.waitUntilFinished(events, 10_000);
    expect(result).toMatchObject({ pong: true, echo: "hello", workerId: "w-int" });

    await events.close();
    await queue.close();
    await connection.quit();
  });

  it("writes a heartbeat with a TTL", async () => {
    const raw = await redis.get(heartbeatKey("w-int"));
    expect(JSON.parse(raw!)).toMatchObject({ id: "w-int", queues: ["system"] });
    const ttl = await redis.pttl(heartbeatKey("w-int"));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(15_000);
  });

  it("removes its heartbeat on a clean stop", async () => {
    await worker.stop();
    expect(await redis.exists(heartbeatKey("w-int"))).toBe(0);
  });
});
