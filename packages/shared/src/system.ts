import { z } from "zod";
import { QUEUE_NAMES } from "./pipeline";

export const componentStatusSchema = z.enum(["up", "down", "degraded"]);
export type ComponentStatus = z.infer<typeof componentStatusSchema>;

export const healthSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
});
export type Health = z.infer<typeof healthSchema>;

export const readinessCheckSchema = z.object({
  name: z.string(),
  status: componentStatusSchema,
  latencyMs: z.number().nonnegative().optional(),
  error: z.string().optional(),
});
export type ReadinessCheck = z.infer<typeof readinessCheckSchema>;

export const readinessSchema = z.object({
  status: componentStatusSchema,
  checks: z.array(readinessCheckSchema),
});
export type Readiness = z.infer<typeof readinessSchema>;

/** What a worker writes to Redis every few seconds so the API can show it is alive. */
export const workerHeartbeatSchema = z.object({
  id: z.string(),
  pid: z.number().int(),
  hostname: z.string(),
  version: z.string(),
  queues: z.array(z.enum(QUEUE_NAMES)),
  startedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});
export type WorkerHeartbeat = z.infer<typeof workerHeartbeatSchema>;

export const WORKER_HEARTBEAT_PREFIX = "animatrix:worker:heartbeat:";
export const WORKER_HEARTBEAT_INTERVAL_MS = 5_000;
export const WORKER_HEARTBEAT_TTL_MS = 15_000;

/** The system status shown in the app shell. */
export const systemStatusSchema = z.object({
  status: componentStatusSchema,
  mode: z.enum(["full", "demo"]),
  version: z.string(),
  checkedAt: z.iso.datetime(),
  components: z.object({
    api: readinessCheckSchema,
    database: readinessCheckSchema,
    redis: readinessCheckSchema,
    workers: readinessCheckSchema.extend({ count: z.number().int().nonnegative() }),
  }),
  workers: z.array(workerHeartbeatSchema),
});
export type SystemStatus = z.infer<typeof systemStatusSchema>;

/** Overall status: down if any required component is down, degraded if any is degraded. */
export function overallStatus(statuses: readonly ComponentStatus[]): ComponentStatus {
  if (statuses.includes("down")) return "down";
  if (statuses.includes("degraded")) return "degraded";
  return "up";
}
