import {
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_HEARTBEAT_PREFIX,
  WORKER_HEARTBEAT_TTL_MS,
  type QueueName,
  type WorkerHeartbeat,
} from "@animatrix/shared";
import type { Redis } from "ioredis";
import type { Logger } from "pino";

export interface WorkerIdentity {
  id: string;
  pid: number;
  hostname: string;
  version: string;
  queues: QueueName[];
  startedAt: Date;
}

export const heartbeatKey = (id: string) => `${WORKER_HEARTBEAT_PREFIX}${id}`;

export function buildHeartbeat(identity: WorkerIdentity, now: Date): WorkerHeartbeat {
  return {
    id: identity.id,
    pid: identity.pid,
    hostname: identity.hostname,
    version: identity.version,
    queues: identity.queues,
    startedAt: identity.startedAt.toISOString(),
    lastSeenAt: now.toISOString(),
  };
}

/**
 * Writes a heartbeat with a TTL every few seconds. If the worker dies, the key expires
 * and the app shell shows the worker as gone within `WORKER_HEARTBEAT_TTL_MS`.
 */
export function startHeartbeat(
  redis: Redis,
  identity: WorkerIdentity,
  logger: Logger,
  intervalMs = WORKER_HEARTBEAT_INTERVAL_MS,
): { stop: () => Promise<void> } {
  const key = heartbeatKey(identity.id);
  const beat = async () => {
    try {
      await redis.set(
        key,
        JSON.stringify(buildHeartbeat(identity, new Date())),
        "PX",
        WORKER_HEARTBEAT_TTL_MS,
      );
    } catch (err) {
      logger.warn({ err: (err as Error).message }, "heartbeat failed");
    }
  };
  void beat();
  const timer = setInterval(() => void beat(), intervalMs);
  timer.unref();

  return {
    stop: async () => {
      clearInterval(timer);
      await redis.del(key).catch(() => undefined);
    },
  };
}
