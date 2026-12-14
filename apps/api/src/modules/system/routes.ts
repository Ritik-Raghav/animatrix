import {
  overallStatus,
  type Health,
  type Readiness,
  type SystemStatus,
  type WorkerHeartbeat,
} from "@animatrix/shared";
import { Router } from "express";
import { runCheck, type SystemProbes } from "./checks";

export interface SystemRouteOptions {
  probes: SystemProbes;
  version: string;
  mode: "full" | "demo";
  checkTimeoutMs?: number;
}

/** Liveness: the process is up. Never touches dependencies. */
export function healthRouter(version: string): Router {
  const router = Router();
  router.get("/health", (_req, res) => {
    const body: Health = {
      status: "ok",
      service: "api",
      version,
      uptimeSeconds: Math.round(process.uptime()),
    };
    res.set("Cache-Control", "no-store").json(body);
  });
  return router;
}

/** Readiness: can this instance serve traffic? 503 when Postgres or Redis is down (F29-T01). */
export function readinessRouter({ probes, checkTimeoutMs }: SystemRouteOptions): Router {
  const router = Router();
  router.get("/ready", async (_req, res) => {
    const checks = await Promise.all([
      runCheck("database", probes.database, checkTimeoutMs),
      runCheck("redis", probes.redis, checkTimeoutMs),
    ]);
    const body: Readiness = { status: overallStatus(checks.map((c) => c.status)), checks };
    res
      .status(body.status === "down" ? 503 : 200)
      .set("Cache-Control", "no-store")
      .json(body);
  });
  return router;
}

/** Everything the app shell's status indicator needs, in one call. Always 200. */
export function systemStatusRouter({
  probes,
  version,
  mode,
  checkTimeoutMs,
}: SystemRouteOptions): Router {
  const router = Router();
  router.get("/system/status", async (_req, res) => {
    let workers: WorkerHeartbeat[] = [];
    const [database, redis, workersCheck] = await Promise.all([
      runCheck("database", probes.database, checkTimeoutMs),
      runCheck("redis", probes.redis, checkTimeoutMs),
      runCheck(
        "workers",
        async () => {
          workers = await probes.workers();
        },
        checkTimeoutMs,
      ),
    ]);

    // No live worker means jobs won't run, but the app itself still works: degraded, not down.
    const workersStatus =
      workersCheck.status === "down" ? "down" : workers.length > 0 ? "up" : "degraded";

    const components: SystemStatus["components"] = {
      api: { name: "api", status: "up" },
      database,
      redis,
      workers: { ...workersCheck, status: workersStatus, count: workers.length },
    };
    const body: SystemStatus = {
      status: overallStatus(Object.values(components).map((c) => c.status)),
      mode,
      version,
      checkedAt: new Date().toISOString(),
      components,
      workers,
    };
    res.set("Cache-Control", "no-store").json(body);
  });
  return router;
}
