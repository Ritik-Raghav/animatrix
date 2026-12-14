import { createPrismaClient } from "@animatrix/db";
import { Redis } from "ioredis";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createLogger } from "@animatrix/shared/logger";
import { databaseProbe, redisProbe, workerHeartbeats } from "./modules/system/checks";
import { APP_VERSION } from "./version";

const SHUTDOWN_TIMEOUT_MS = 10_000;

const env = loadConfig();
const logger = createLogger({
  level: env.LOG_LEVEL,
  pretty: env.NODE_ENV === "development",
  service: "api",
});

const db = createPrismaClient({ connectionString: env.DATABASE_URL });
const redis = new Redis(env.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: 2 });
redis.on("error", (err) => logger.warn({ err: err.message }, "redis connection error"));

const app = createApp({
  logger,
  version: APP_VERSION,
  mode: env.ANIMATRIX_MODE,
  trustProxy: env.TRUST_PROXY,
  probes: {
    database: databaseProbe(db),
    redis: redisProbe(redis),
    workers: workerHeartbeats(redis),
  },
});

const server = app.listen(env.API_PORT, env.API_HOST, () => {
  logger.info(
    { port: env.API_PORT, mode: env.ANIMATRIX_MODE, version: APP_VERSION },
    "api listening",
  );
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");
  const force = setTimeout(() => {
    logger.error("shutdown timed out, exiting");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await Promise.allSettled([db.$disconnect(), redis.quit()]);
  logger.info("shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
