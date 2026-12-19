import { LocalStorage } from "@animatrix/shared/storage";
import { dataDir } from "@animatrix/shared/env";
import type { NarrationJob, SpeechJob } from "@animatrix/shared";
import { keyringFromEnv } from "@animatrix/ai/secrets";
import { ensureVoiceServer } from "@animatrix/tts/runtime";
import { createPrismaClient } from "@animatrix/db";
import { QUEUE_PREFIX, type LlmJobData, type TtsJobData } from "@animatrix/shared";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createLogger } from "@animatrix/shared/logger";
import { ensureLocalWorkspace } from "./modules/ai/workspace";
import { redisEventBus } from "./modules/projects/events";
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

// A malformed key stops start-up; a missing one only disables saving API keys.
const keyring = keyringFromEnv(env);
if (!keyring) logger.warn("ANIMATRIX_KEK is not set: API keys can't be saved until it is");

const llmQueue = new Queue<LlmJobData>("llm", {
  connection: new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
  prefix: QUEUE_PREFIX,
});
llmQueue.on("error", (err) => logger.warn({ err: err.message }, "llm queue error"));

const renderQueue = new Queue<LlmJobData>("render", {
  connection: new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
  prefix: QUEUE_PREFIX,
});
renderQueue.on("error", (err) => logger.warn({ err: err.message }, "render queue error"));
const ttsQueue = new Queue<TtsJobData | NarrationJob | SpeechJob>("tts", {
  connection: new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }),
  prefix: QUEUE_PREFIX,
});
ttsQueue.on("error", (err) => logger.warn({ err: err.message }, "tts queue error"));

if (env.ANIMATRIX_MODE === "full") {
  await ensureLocalWorkspace(db).catch((err: unknown) =>
    logger.error({ err }, "couldn't create the local workspace; is the database migrated?"),
  );
}

const enqueueLlm = async (data: LlmJobData) => {
  // One attempt: the fallback chain inside the job does the retrying (F04-T07).
  await (
    (data.kind === "step_run" && data.step === "render") || data.kind === "clip_render"
      ? renderQueue
      : llmQueue
  ).add(data.kind, data, {
    jobId: data.jobId,
    attempts: 1,
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 24 * 3600 },
  });
};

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
  ai: {
    db,
    keyring,
    localUrls: { ollama: env.OLLAMA_URL, lmstudio: env.LMSTUDIO_URL },
    enqueue: enqueueLlm,
  },
  projects: {
    db,
    storage: new LocalStorage(dataDir(env)),
    enqueueVoice: async (data) => {
      await ttsQueue.add(data.kind, data, {
        jobId: data.jobId,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: { age: 604800 },
      });
    },
    enqueueSpeech: async (data) => {
      await ttsQueue.add(data.kind, data, {
        jobId: data.jobId,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: { age: 604800 },
      });
    },
    enqueue: enqueueLlm,
    events: redisEventBus(redis),
  },
  voice: {
    db,
    keyring,
    ttsUrl: env.TTS_URL,
    dataDir: dataDir(env),
    ownPython: process.env.PIPELINE_PYTHON,
    ensureVoiceServer: () => ensureVoiceServer({ url: env.TTS_URL, dataDir: dataDir(env) }),
    enqueue: async (data) => {
      await ttsQueue.add(data.kind, data, {
        jobId: data.jobId,
        attempts: 1,
        removeOnComplete: { age: 24 * 3600 },
        removeOnFail: { age: 7 * 24 * 3600 },
      });
    },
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
  await Promise.allSettled([
    db.$disconnect(),
    redis.quit(),
    llmQueue.close(),
    renderQueue.close(),
    ttsQueue.close(),
  ]);
  logger.info("shutdown complete");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
