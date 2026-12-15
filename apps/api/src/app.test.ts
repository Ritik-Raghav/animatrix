import {
  healthSchema,
  problemSchema,
  readinessSchema,
  systemStatusSchema,
} from "@animatrix/shared";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { fail, hang, testApp } from "./test/helpers";

describe("GET /health", () => {
  it("returns liveness without touching dependencies", async () => {
    const res = await request(
      testApp({ database: fail("db down"), redis: fail("redis down") }),
    ).get("/health");
    expect(res.status).toBe(200);
    const body = healthSchema.parse(res.body);
    expect(body.version).toBe("9.9.9");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("GET /ready (F29-T01)", () => {
  it("is 200 when Postgres and Redis are up", async () => {
    const res = await request(testApp()).get("/ready");
    expect(res.status).toBe(200);
    expect(readinessSchema.parse(res.body).status).toBe("up");
  });

  it("is 503 when Postgres is down", async () => {
    const res = await request(testApp({ database: fail("connection refused") })).get("/ready");
    expect(res.status).toBe(503);
    const body = readinessSchema.parse(res.body);
    expect(body.checks.find((c) => c.name === "database")).toMatchObject({
      status: "down",
      error: "connection refused",
    });
  });

  it("is 503 when Redis is down", async () => {
    const res = await request(testApp({ redis: fail("ECONNREFUSED") })).get("/ready");
    expect(res.status).toBe(503);
  });

  it("treats a hanging dependency as down once the timeout passes", async () => {
    const res = await request(testApp({ database: hang })).get("/ready");
    expect(res.status).toBe(503);
    expect(res.body.checks[0].error).toMatch(/timed out/);
  });
});

describe("GET /api/v1/system/status", () => {
  it("is up with a live worker", async () => {
    const res = await request(testApp()).get("/api/v1/system/status");
    expect(res.status).toBe(200);
    const body = systemStatusSchema.parse(res.body);
    expect(body.status).toBe("up");
    expect(body.components.workers.count).toBe(1);
    expect(body.mode).toBe("full");
  });

  it("is degraded, not down, when no worker is running", async () => {
    const res = await request(testApp({ workers: () => Promise.resolve([]) })).get(
      "/api/v1/system/status",
    );
    const body = systemStatusSchema.parse(res.body);
    expect(body.status).toBe("degraded");
    expect(body.components.workers).toMatchObject({ status: "degraded", count: 0 });
  });

  it("is down when the database is down, and still answers 200", async () => {
    const res = await request(testApp({ database: fail("nope") })).get("/api/v1/system/status");
    expect(res.status).toBe(200);
    expect(systemStatusSchema.parse(res.body).status).toBe("down");
  });
});

describe("unknown routes", () => {
  it("F04-T05: keeps query credentials out of access logs and problem details", async () => {
    const logs: string[] = [];
    const logger = pino({}, { write: (line) => logs.push(line) });
    const res = await request(testApp({}, { logger })).get("/api/v1/nope?code=private-value");
    expect(problemSchema.parse(res.body).instance).toBe("/api/v1/nope");
    expect(res.text).not.toContain("private-value");
    expect(logs.join("")).toContain("/api/v1/nope");
    expect(logs.join("")).not.toContain("private-value");
  });

  it("return RFC 9457 problem details with the request ID", async () => {
    const res = await request(testApp()).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/application\/problem\+json/);
    const body = problemSchema.parse(res.body);
    expect(body.type).toBe("https://animatrix.dev/errors/not-found");
    expect(body.requestId).toBe(res.headers["x-request-id"]);
    expect(body.instance).toBe("/api/v1/nope");
  });
});

describe("request IDs (F29-T02)", () => {
  it("generates one when none is sent", async () => {
    const res = await request(testApp()).get("/health");
    expect(res.headers["x-request-id"]).toMatch(/^req_[A-Za-z0-9_-]{16}$/);
  });

  it("keeps a safe incoming ID", async () => {
    const res = await request(testApp()).get("/health").set("X-Request-Id", "trace-abc12345");
    expect(res.headers["x-request-id"]).toBe("trace-abc12345");
  });

  it("replaces an unsafe incoming ID (log injection)", async () => {
    const res = await request(testApp())
      .get("/health")
      .set("X-Request-Id", "bad id\twith spaces and tabs");
    expect(res.headers["x-request-id"]).toMatch(/^req_/);
  });
});

describe("security headers (X-T06)", () => {
  it("are set on every response", async () => {
    for (const path of ["/health", "/api/v1/system/status", "/api/v1/missing"]) {
      const res = await request(testApp()).get(path);
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
      expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(res.headers["strict-transport-security"]).toBeDefined();
      expect(res.headers["x-powered-by"]).toBeUndefined();
    }
  });
});
