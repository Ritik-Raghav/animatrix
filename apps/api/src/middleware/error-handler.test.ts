import { problemSchema } from "@animatrix/shared";
import express from "express";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { HttpError } from "../errors";
import { errorHandler } from "./error-handler";
import { requestId } from "./request-id";

function appThatThrows(error: unknown) {
  const logger = pino({ level: "silent" });
  const spy = vi.spyOn(logger, "error");
  const app = express();
  app.use(requestId());
  app.use(express.json({ limit: "10b" }));
  app.post("/echo", (req, res) => {
    res.json(req.body);
  });
  app.get("/boom", () => {
    throw error;
  });
  app.use(errorHandler(logger));
  return { app, spy };
}

describe("errorHandler", () => {
  it("maps HttpError to its status and type", async () => {
    const { app } = appThatThrows(HttpError.conflict("Step is locked"));
    const res = await request(app).get("/boom");
    expect(res.status).toBe(409);
    expect(problemSchema.parse(res.body)).toMatchObject({
      type: "https://animatrix.dev/errors/conflict",
      detail: "Step is locked",
    });
  });

  it("maps ZodError to 422 with field errors (X-T02)", async () => {
    const parsed = z.object({ title: z.string().min(1) }).safeParse({ title: "" });
    const { app } = appThatThrows(parsed.error);
    const res = await request(app).get("/boom");
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([{ path: "title", message: expect.any(String) }]);
  });

  it("returns 400 for malformed JSON", async () => {
    const { app } = appThatThrows(null);
    const res = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.title).toBe("Malformed JSON");
  });

  it("returns 413 for a body over the limit", async () => {
    const { app } = appThatThrows(null);
    const res = await request(app).post("/echo").send({ text: "far too long for ten bytes" });
    expect(res.status).toBe(413);
  });

  it("hides the message of unknown errors and logs it", async () => {
    const { app, spy } = appThatThrows(new Error("password=hunter2 leaked"));
    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
    expect(spy).toHaveBeenCalledOnce();
  });
});
