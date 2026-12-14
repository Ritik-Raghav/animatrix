import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { ApiError, apiGet } from "./api";

const schema = z.object({ ok: z.boolean() });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("apiGet", () => {
  it("parses a successful response with the schema", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { ok: true }));
    await expect(apiGet("/x", schema)).resolves.toEqual({ ok: true });
  });

  it("rejects a response that doesn't match the schema", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { ok: "yes" }));
    await expect(apiGet("/x", schema)).rejects.toBeInstanceOf(z.ZodError);
  });

  it("surfaces problem details from the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(409, {
        type: "https://animatrix.dev/errors/conflict",
        title: "Conflict",
        status: 409,
        detail: "Step is locked",
      }),
    );
    const err = await apiGet("/x", schema).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe("Step is locked");
    expect((err as ApiError).problem?.status).toBe(409);
    expect((err as ApiError).isUnreachable).toBe(false);
  });

  it("explains a network failure in plain words", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const err = (await apiGet("/x", schema).catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(0);
    expect(err.isUnreachable).toBe(true);
    expect(err.message).toMatch(/Can't reach the Animatrix API/);
  });

  it("treats a proxy 502 as unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 502 }));
    const err = (await apiGet("/x", schema).catch((e: unknown) => e)) as ApiError;
    expect(err.isUnreachable).toBe(true);
  });
});
