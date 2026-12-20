import type { Hardware } from "@animatrix/ai/hardware";
import { createPrismaClient, type Database } from "@animatrix/db";
import { localSetupSchema, type LlmJobData } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AppDeps } from "../src/app";
import { ensureLocalWorkspace } from "../src/modules/ai/workspace";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current";
const LAPTOP: Hardware = {
  gpu: {
    vendor: "nvidia",
    name: "NVIDIA GeForce RTX 3050 6GB Laptop GPU",
    vramMb: 6144,
    unified: false,
  },
  ramMb: 16_000,
  freeDiskMb: 18_000,
};

/** A stand-in Ollama that answers by path. */
function ollama(installed: string[] | null): typeof fetch {
  return (input: string | URL | Request) => {
    if (!installed) return Promise.reject(new TypeError("fetch failed"));
    const path = new URL(
      typeof input === "string" ? input : input instanceof URL ? input : input.url,
    ).pathname;
    const body =
      path === "/api/v1/models"
        ? { models: installed.map((key) => ({ type: "llm", key })) }
        : path === "/api/version"
          ? { version: "0.14.1" }
          : {
              models: installed.map((name) => ({
                name,
                size: 2.2e9,
                details: { parameter_size: "3B" },
              })),
            };
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }),
    );
  };
}

describe("local model setup API against real Postgres (F04, M2b)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  const enqueued: LlmJobData[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
  });

  beforeEach(async () => {
    await db.job.deleteMany();
    await db.modelCapability.deleteMany();
    await db.workspace.updateMany({ data: { profile: {} } });
    enqueued.length = 0;
  });

  function app(
    options: { hardware?: Hardware; installed?: string[] | null; mode?: AppDeps["mode"] } = {},
  ) {
    const hardware = options.hardware ?? LAPTOP;
    return createApp({
      logger: silentLogger,
      version: "test",
      mode: options.mode ?? "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      ai: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        fetch: ollama(options.installed === undefined ? ["granite4.2:3b"] : options.installed),
        detectHardware: () => Promise.resolve(hardware),
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
      },
    });
  }

  const setup = async (server: ReturnType<typeof app>) =>
    localSetupSchema.parse((await request(server).get(`${W}/local/setup`).expect(200)).body);

  it("sorts the catalogue by what this computer can run (F04-T17)", async () => {
    const result = await setup(app());
    expect(result.hardware).toMatchObject({ source: "detected", gpu: { vramMb: 6144 } });
    expect(result.ollama).toMatchObject({ reachable: true, version: "0.14.1" });
    const fit = Object.fromEntries(result.models.map((m) => [m.id, m.fit]));
    expect(fit).toMatchObject({
      "granite4.2:3b": "well",
      "granite4.2:8b": "slow",
      "gpt-oss:20b": "slow",
      "qwen4:35b-a3b": "too_large",
    });
    const granite = result.models.find((m) => m.id === "granite4.2:3b")!;
    expect(granite).toMatchObject({
      installed: true,
      licence: "Apache 2.0",
      libraryUrl: "https://ollama.com/library/granite4.2",
    });
    expect(result.models.find((m) => m.id === "gpt-oss:20b")!.tiers.script).toBe("supported");
  });

  it("lets the creator say what the computer has when it can't be read", async () => {
    const server = app({ hardware: { gpu: null, ramMb: 32_000, freeDiskMb: null } });
    expect((await setup(server)).hardware.source).toBe("none");

    const chosen = await request(server).put(`${W}/hardware`).send({ vramGb: 24 }).expect(200);
    expect(chosen.body).toMatchObject({
      source: "manual",
      gpu: { vramMb: 24_576, vendor: "manual" },
    });
    const after = await setup(server);
    expect(after.models.find((m) => m.id === "gemma4:26b")!.fit).toBe("well");

    await request(server).put(`${W}/hardware`).send({ clear: true }).expect(200);
    expect((await setup(server)).hardware.source).toBe("none");
    await request(server).put(`${W}/hardware`).send({ vramGb: -1 }).expect(422);
  });

  it("starts a download only when it can finish (F04-T18)", async () => {
    const server = app();
    await request(server).post(`${W}/local/downloads`).send({ model: "llama2:7b" }).expect(422);
    const installed = await request(server)
      .post(`${W}/local/downloads`)
      .send({ model: "granite4.2:3b" });
    expect(installed.status).toBe(409);
    expect(installed.body.detail).toMatch(/already downloaded/);

    // 37 GB won't fit in 18 GB: refused before anything starts.
    const full = await request(server)
      .post(`${W}/local/downloads`)
      .send({ model: "qwen4:35b-a3b" });
    expect(full.status).toBe(409);
    expect(full.body.detail).toMatch(
      /^Not enough free space: Qwen 4 35B A3B needs about 38 GB and 17\.6 GB is free\.$/,
    );
    expect(enqueued).toEqual([]);

    const started = await request(server)
      .post(`${W}/local/downloads`)
      .send({ model: "gpt-oss:20b" });
    expect(started.status).toBe(202);
    expect(enqueued).toEqual([
      {
        kind: "pull_model",
        jobId: started.body.jobId,
        workspaceId: expect.any(String),
        model: "gpt-oss:20b",
      },
    ]);
    await request(server).post(`${W}/local/downloads`).send({ model: "gpt-oss:20b" }).expect(409);

    const view = await setup(server);
    expect(view.models.find((m) => m.id === "gpt-oss:20b")!.job).toMatchObject({
      id: started.body.jobId,
      kind: "pull_model",
      progress: { phase: "queued", model: "gpt-oss:20b" },
    });
  });

  it("deletes a downloaded model, and only with consent from the steps that use it", async () => {
    const server = app({ installed: ["granite4.2:3b"] });
    const workspaceId = (await db.workspace.findFirstOrThrow()).id;
    const account = await db.providerCredential.create({
      data: { workspaceId, kind: "llm", provider: "ollama", label: "Ollama" },
    });
    for (const [stage, order] of [
      ["script", 0],
      ["pitches", 1],
    ] as const)
      await db.stageModelSetting.create({
        data: { workspaceId, stage, providerCredentialId: account.id, model: "granite4.2:3b", fallbackOrder: order }, // prettier-ignore
      });
    await db.modelCapability.create({
      data: { provider: "ollama", model: "granite4.2:3b", jsonOk: true, jsonPasses: 3, jsonTries: 3, contextOk: true, tier: "supported" }, // prettier-ignore
    });
    const del = (model: string, release = false) =>
      request(server).delete(`${W}/local/models?${new URLSearchParams({ model, ...(release ? { release: "1" } : {}) }).toString()}`); // prettier-ignore

    const asked = await del("granite4.2:3b").expect(409);
    expect(asked.body.detail).toMatch(/script, pitches use granite4.2:3b/);
    expect(await db.stageModelSetting.count()).toBe(2);

    const done = await del("granite4.2:3b", true).expect(200);
    expect(done.body).toEqual({ freedBytes: 2.2e9, released: ["script", "pitches"] });
    expect(await db.stageModelSetting.count()).toBe(0);
    expect(await db.modelCapability.count()).toBe(0);
    await db.providerCredential.delete({ where: { id: account.id } });

    // Not while it downloads.
    await request(server).post(`${W}/local/downloads`).send({ model: "granite4.2:8b" }).expect(202);
    expect((await del("granite4.2:8b").expect(409)).body.detail).toMatch(/still downloading/);
    await request(server).delete(`${W}/local/models`).expect(422);
  });

  it("explains that Ollama must be running to download", async () => {
    const res = await request(app({ installed: null }))
      .post(`${W}/local/downloads`)
      .send({ model: "gpt-oss:20b" });
    expect(res.status).toBe(409);
    expect(res.body.detail).toMatch(/Ollama isn't running.*ollama serve/);
  });

  it("cancels a running job once", async () => {
    const server = app();
    const { jobId } = (
      await request(server).post(`${W}/local/downloads`).send({ model: "granite4.2:8b" })
    ).body;
    const cancelled = await request(server).post(`/api/v1/jobs/${jobId}/cancel`).expect(200);
    expect(cancelled.body).toMatchObject({ state: "cancelled", result: { phase: "cancelled" } });
    await request(server).post(`/api/v1/jobs/${jobId}/cancel`).expect(409);
    expect((await setup(server)).models.find((m) => m.id === "granite4.2:8b")!.job).toBeNull();
  });

  it("F04-T09: separates checks for identical model names on two runtimes", async () => {
    const server = app();
    const model = "granite4.2:3b";
    for (const provider of ["lmstudio", "ollama"]) {
      await request(server).post(`${W}/local/checks`).send({ provider, model }).expect(202);
    }
    const view = await setup(server);
    expect(view.checks).toMatchObject([{ provider: "lmstudio", progress: { model } }]);
    expect(view.models.find((m) => m.id === model)?.job?.progress.provider).toBe("ollama");
  });

  it("checks an installed model, and applies a failed check to its tiers", async () => {
    const server = app();
    await request(server)
      .post(`${W}/local/checks`)
      .send({ provider: "ollama", model: "qwen3.8:27b" })
      .expect(422);
    const res = await request(server)
      .post(`${W}/local/checks`)
      .send({ provider: "ollama", model: "granite4.2:3b" });
    expect(res.status).toBe(202);
    expect(enqueued.at(-1)).toMatchObject({
      kind: "check_model",
      provider: "ollama",
      model: "granite4.2:3b",
    });

    await db.modelCapability.create({
      data: {
        provider: "ollama",
        model: "gpt-oss:20b",
        jsonOk: false,
        jsonPasses: 1,
        jsonTries: 3,
        contextOk: true,
        tier: "weak",
        tokensPerSec: 9.5,
      },
    });
    const view = await setup(server);
    const gpt = view.models.find((m) => m.id === "gpt-oss:20b")!;
    expect(gpt.capability).toMatchObject({ verdict: "weak", jsonPasses: 1, tokensPerSec: 9.5 });
    expect(gpt.tiers.pitches).toBe("weak");
    const discovery = await request(app({ installed: ["gpt-oss:20b"] }))
      .get(`${W}/local`)
      .expect(200);
    expect(discovery.body.runtimes).toContainEqual(
      expect.objectContaining({
        provider: "ollama",
        models: [expect.objectContaining({ tiers: expect.objectContaining({ pitches: "weak" }) })],
      }),
    );
  });

  it("isn't there in demo mode (F04-T16)", async () => {
    const demo = app({ mode: "demo" });
    await request(demo).get(`${W}/local/setup`).expect(404);
    await request(demo).post(`${W}/local/downloads`).send({ model: "gpt-oss:20b" }).expect(404);
  });
});
