import { createPrismaClient, type Database } from "@animatrix/db";
import { readinessSchema, systemStatusSchema } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Redis } from "ioredis";
import request from "supertest";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { databaseProbe, redisProbe, workerHeartbeats } from "../src/modules/system/checks";
import { silentLogger } from "../src/test/helpers";

describe("readiness against real Postgres and Redis (F29-T01)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let redis: Redis;

  beforeAll(async () => {
    [pg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:17-alpine").start(),
      new GenericContainer("redis:7-alpine").withExposedPorts(6379).start(),
    ]);
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    redis = new Redis(redisContainer.getMappedPort(6379), redisContainer.getHost(), {
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
  });

  afterAll(async () => {
    await db?.$disconnect();
    redis?.disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
  });

  const app = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      checkTimeoutMs: 1_000,
      probes: {
        database: databaseProbe(db),
        redis: redisProbe(redis),
        workers: workerHeartbeats(redis),
      },
    });

  it("is ready when both are up", async () => {
    const res = await request(app()).get("/ready");
    expect(res.status).toBe(200);
    expect(readinessSchema.parse(res.body).checks.map((c) => c.status)).toEqual(["up", "up"]);
  });

  it("lists a worker that wrote a heartbeat", async () => {
    const now = new Date().toISOString();
    await redis.set(
      "animatrix:worker:heartbeat:w-int",
      JSON.stringify({
        id: "w-int",
        pid: 1,
        hostname: "ci",
        version: "test",
        queues: ["system"],
        startedAt: now,
        lastSeenAt: now,
      }),
      "PX",
      15_000,
    );
    const res = await request(app()).get("/api/v1/system/status");
    const body = systemStatusSchema.parse(res.body);
    expect(body.components.workers.count).toBe(1);
    expect(body.status).toBe("up");
  });

  it("is not ready once Redis stops", async () => {
    await redisContainer.stop();
    const res = await request(app()).get("/ready");
    expect(res.status).toBe(503);
    expect(readinessSchema.parse(res.body).checks.find((c) => c.name === "redis")?.status).toBe(
      "down",
    );
  });
});
