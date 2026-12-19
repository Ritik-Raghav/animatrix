import { keyringFromEnv } from "@animatrix/ai/secrets";
import { createPrismaClient } from "@animatrix/db";
import { createLogger } from "@animatrix/shared/logger";
import { loadConfig, pipelineConfig } from "./config";
import { ensureVoiceServer } from "@animatrix/tts/runtime";
import { startWorker } from "./runtime";
import { APP_VERSION } from "./version";

const SHUTDOWN_TIMEOUT_MS = 30_000;

const env = loadConfig();
const logger = createLogger({
  level: env.LOG_LEVEL,
  pretty: env.NODE_ENV === "development",
  service: "worker",
});

const db = createPrismaClient({ connectionString: env.DATABASE_URL, max: 8 });
const keyring = keyringFromEnv(env);
if (!keyring) logger.warn("ANIMATRIX_KEK is not set: jobs can only use local models");

const worker = await startWorker({
  redisUrl: env.REDIS_URL,
  logger,
  version: APP_VERSION,
  ...(env.WORKER_ID ? { workerId: env.WORKER_ID } : {}),
  llm: {
    db,
    keyring,
    localUrls: { ollama: env.OLLAMA_URL, lmstudio: env.LMSTUDIO_URL },
    files: {
      dataDir: pipelineConfig(env).dataDir,
      chrome: env.ANIMATRIX_CHROME || null,
      python: env.PIPELINE_PYTHON,
      pipelineDir: pipelineConfig(env).dir,
    },
  },
  tts: {
    pipeline: pipelineConfig(env),
    db,
    keyring,
    ttsUrl: env.TTS_URL,
    ollamaUrl: env.OLLAMA_URL,
    ensureVoiceServer: () =>
      ensureVoiceServer({ url: env.TTS_URL, dataDir: pipelineConfig(env).dataDir }),
  },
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
  await db.$disconnect();
  logger.info("shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
