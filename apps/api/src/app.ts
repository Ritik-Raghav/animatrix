import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import { errorHandler } from "./middleware/error-handler";
import { notFound } from "./middleware/not-found";
import { requestId } from "./middleware/request-id";
import type { SystemProbes } from "./modules/system/checks";
import { healthRouter, readinessRouter, systemStatusRouter } from "./modules/system/routes";
import { aiRouter, type AiRouteDeps } from "./modules/ai/routes";
import { projectsRouter, type ProjectRouteDeps } from "./modules/projects/routes";
import { clipsRouter } from "./modules/clips/routes";
import { speechRouter } from "./modules/speech/routes";
import { libraryRouter } from "./modules/library/routes";
import { storageRouter } from "./modules/storage/routes";
import { notificationsRouter } from "./modules/notifications/routes";
import { channelRouter } from "./modules/channel/routes";
import { voiceRouter, type VoiceRouteDeps } from "./modules/voice/routes";

export interface AppDeps {
  logger: Logger;
  probes: SystemProbes;
  version: string;
  mode: "full" | "demo";
  trustProxy?: boolean;
  checkTimeoutMs?: number;
  /** Providers, stage models and sample pitches (F04). Left out in tests that don't need them. */
  ai?: Omit<AiRouteDeps, "mode">;
  /** Voice providers, the default voice, pronunciations and the voice profile (F05). */
  voice?: Omit<VoiceRouteDeps, "mode">;
  /** Projects, steps, versions, the topic queue, jobs and live events (M3a). */
  projects?: Omit<ProjectRouteDeps, "mode">;
}

export const API_PREFIX = "/api/v1";
export const JSON_BODY_LIMIT = "1mb";

/** Builds the Express app. All I/O comes in through `deps`, so tests can swap it out. */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", deps.trustProxy ? 1 : false);
  app.set("json spaces", 0);

  app.use(requestId());
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (req) => (req as express.Request).requestId,
      // Keep request logs short: no headers (they can carry cookies and keys).
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url.split("?", 1)[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/ready" },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
    }),
  );
  // The API only ever returns JSON, so the strictest possible policy applies (X-T06).
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
    }),
  );
  app.use(express.json({ limit: JSON_BODY_LIMIT, strict: true }));

  const routeOptions = {
    probes: deps.probes,
    version: deps.version,
    mode: deps.mode,
    ...(deps.checkTimeoutMs ? { checkTimeoutMs: deps.checkTimeoutMs } : {}),
  };
  app.use(healthRouter(deps.version));
  app.use(readinessRouter(routeOptions));

  const api = express.Router();
  api.use(systemStatusRouter(routeOptions));
  if (deps.ai) api.use(aiRouter({ ...deps.ai, mode: deps.mode }));
  if (deps.voice) api.use(voiceRouter({ ...deps.voice, mode: deps.mode }));
  if (deps.projects) {
    api.use(projectsRouter({ ...deps.projects, mode: deps.mode }));
    api.use(clipsRouter({ ...deps.projects, mode: deps.mode }));
    api.use(libraryRouter({ ...deps.projects, mode: deps.mode }));
    api.use(storageRouter({ ...deps.projects, mode: deps.mode }));
    api.use(notificationsRouter(deps.projects));
    api.use(channelRouter({ ...deps.projects, mode: deps.mode }));
    if (deps.projects.enqueueSpeech)
      api.use(
        speechRouter({ ...deps.projects, enqueue: deps.projects.enqueueSpeech, mode: deps.mode }),
      );
  }
  app.use(API_PREFIX, api);

  app.use(notFound());
  app.use(errorHandler(deps.logger));
  return app;
}
