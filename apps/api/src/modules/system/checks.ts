import {
  WORKER_HEARTBEAT_PREFIX,
  workerHeartbeatSchema,
  type ReadinessCheck,
  type WorkerHeartbeat,
} from "@animatrix/shared";
import type { Database } from "@animatrix/db";
import type { Redis } from "ioredis";

/** A dependency probe: resolves when healthy, rejects (or times out) when not. */
export type Probe = () => Promise<unknown>;

export interface SystemProbes {
  database: Probe;
  redis: Probe;
  /** Live workers, from their Redis heartbeats. */
  workers: () => Promise<WorkerHeartbeat[]>;
}

export const DEFAULT_CHECK_TIMEOUT_MS = 2_000;

/** Runs a probe with a timeout and reports its status and latency. Never throws. */
export async function runCheck(
  name: string,
  probe: Probe,
  timeoutMs = DEFAULT_CHECK_TIMEOUT_MS,
): Promise<ReadinessCheck> {
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
    return { name, status: "up", latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return {
      name,
      status: "down",
      latencyMs: Math.round(performance.now() - started),
      error: err instanceof Error ? err.message : "unknown error",
    };
  } finally {
    clearTimeout(timer);
  }
}

export const databaseProbe =
  (db: Database): Probe =>
  () =>
    db.$queryRaw`SELECT 1`;

export const redisProbe =
  (redis: Redis): Probe =>
  () =>
    redis.ping();

/** Reads every worker heartbeat; ignores keys that don't parse (a worker from another version). */
export const workerHeartbeats = (redis: Redis) => async (): Promise<WorkerHeartbeat[]> => {
  const keys: string[] = [];
  let cursor = "0";
  do {
    const [next, batch] = await redis.scan(
      cursor,
      "MATCH",
      `${WORKER_HEARTBEAT_PREFIX}*`,
      "COUNT",
      100,
    );
    cursor = next;
    keys.push(...batch);
  } while (cursor !== "0");
  if (keys.length === 0) return [];

  const values = await redis.mget(...keys);
  return values.flatMap((raw) => {
    if (!raw) return [];
    try {
      const parsed = workerHeartbeatSchema.safeParse(JSON.parse(raw));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
};
