import { createLogger } from "@animatrix/shared/logger";
import { loadConfig } from "./config";
import { startWorker } from "./runtime";
import { APP_VERSION } from "./version";

const SHUTDOWN_TIMEOUT_MS = 30_000;

const env = loadConfig();
const logger = createLogger({
  level: env.LOG_LEVEL,
  pretty: env.NODE_ENV === "development",
  service: "worker",
});

const worker = await startWorker({
  redisUrl: env.REDIS_URL,
  logger,
  version: APP_VERSION,
  ...(env.WORKER_ID ? { workerId: env.WORKER_ID } : {}),
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down; waiting for running jobs");
  const force = setTimeout(() => {
    logger.error("shutdown timed out, exiting");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  force.unref();
  await worker.stop();
  logger.info("shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
