import type { Redis } from "ioredis";

export const GPU_LOCK_KEY = "animatrix:gpu:lock";
const TTL_MS = 60_000;

/** Deletes or extends the lock only while this job still holds it. */
const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
const RENEW = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end`;

export class GpuBusy extends Error {
  override name = "GpuBusy";
}

/**
 * One job on the graphics card at a time (ARCHITECTURE.md section 8.1, F23-T03): a Redis key set
 * with NX and a 60 s expiry, renewed while the work runs, so a crashed worker frees it.
 */
export async function withGpuLock<T>(
  redis: Redis,
  owner: string,
  work: () => Promise<T>,
  options: { waitMs?: number; pollMs?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const { waitMs = 10 * 60_000, pollMs = 1_000, signal } = options;
  const deadline = Date.now() + waitMs;
  while ((await redis.set(GPU_LOCK_KEY, owner, "PX", TTL_MS, "NX")) !== "OK") {
    if (signal?.aborted) throw signal.reason as Error;
    if (Date.now() > deadline)
      throw new GpuBusy("The graphics card is busy with another job. Try again shortly.");
    await new Promise((r) => setTimeout(r, pollMs));
  }
  const renew = setInterval(() => {
    void redis.eval(RENEW, 1, GPU_LOCK_KEY, owner, String(TTL_MS)).catch(() => undefined);
  }, TTL_MS / 3);
  try {
    return await work();
  } finally {
    clearInterval(renew);
    await redis.eval(RELEASE, 1, GPU_LOCK_KEY, owner).catch(() => undefined);
  }
}
