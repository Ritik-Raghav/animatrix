import type { WorkerHeartbeat } from "@animatrix/shared";
import { pino } from "pino";
import { createApp, type AppDeps } from "../app";
import type { SystemProbes } from "../modules/system/checks";

export const silentLogger = pino({ level: "silent" });

export const ok = () => Promise.resolve();
export const fail = (message: string) => () => Promise.reject(new Error(message));
export const hang = () => new Promise<never>(() => undefined);

export function heartbeat(overrides: Partial<WorkerHeartbeat> = {}): WorkerHeartbeat {
  const now = new Date().toISOString();
  return {
    id: "worker-1",
    pid: 123,
    hostname: "test",
    version: "0.1.0",
    queues: ["system"],
    startedAt: now,
    lastSeenAt: now,
    ...overrides,
  };
}

export function testApp(probes: Partial<SystemProbes> = {}, deps: Partial<AppDeps> = {}) {
  return createApp({
    logger: silentLogger,
    version: "9.9.9",
    mode: "full",
    checkTimeoutMs: 100,
    probes: {
      database: ok,
      redis: ok,
      workers: () => Promise.resolve([heartbeat()]),
      ...probes,
    },
    ...deps,
  });
}
