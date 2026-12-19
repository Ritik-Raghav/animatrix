import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, type Database } from "@animatrix/db";
import { clipListSchema, clipViewSchema, type LlmJobData } from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/clips";
const BODY = { script: "Stars shine because they are hot. Light escapes slowly.", seconds: 20, format: "short" }; // prettier-ignore

describe("standalone animations against real Postgres (Animation section)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let dataDir: string;
  let bus: ReturnType<typeof memoryEventBus>;
  const enqueued: LlmJobData[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
    dataDir = await mkdtemp(join(tmpdir(), "animatrix-clips-"));
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
    await rm(dataDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await db.job.deleteMany();
    await db.clip.deleteMany();
    await db.stageModelSetting.deleteMany();
    await db.providerCredential.deleteMany();
    enqueued.length = 0;
    bus = memoryEventBus();
  });

  const app = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      projects: {
        db,
        storage: new LocalStorage(dataDir),
        events: bus,
        enqueue: (data) => {
          enqueued.push(data);
          return Promise.resolve();
        },
      },
    });

  async function animator(provider: "claudeCode" | "openai") {
    const account = await db.providerCredential.create({
      data: { workspaceId: LOCAL_WORKSPACE.id, kind: "llm", provider, label: provider },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: LOCAL_WORKSPACE.id,
        stage: "scenes",
        providerCredentialId: account.id,
        model: "opus",
        fallbackOrder: 0,
      },
    });
  }

  it("needs a coding agent chosen for Animation before it starts", async () => {
    const server = app();
    const none = await request(server).post(W).send(BODY);
    expect(none.status).toBe(409);
    expect(none.body.detail).toMatch(/Choose a model for Animation/);
    await animator("openai");
    const api = await request(server).post(W).send(BODY);
    expect(api.status).toBe(409);
    expect(api.body.detail).toMatch(/Claude Code or Codex/);
    expect(await db.clip.count()).toBe(0);
  });

  it("creates the clip, queues the animator and allows one job at a time", async () => {
    await animator("claudeCode");
    const server = app();
    const res = await request(server).post(W).send(BODY);
    expect(res.status).toBe(202);
    const clip = clipViewSchema.parse(res.body);
    expect(clip).toMatchObject({
      title: "Stars shine because they are hot",
      seconds: 20,
      format: "short",
      preview: null,
      job: { kind: "clip_generate", state: "queued" },
    });
    expect(enqueued).toEqual([
      expect.objectContaining({ kind: "clip_generate", clipId: clip.id, allowCli: true }),
    ]);
    expect(bus.events).toContainEqual(expect.objectContaining({ type: "clip", clipId: clip.id }));

    const busy = await request(server).post(`${W}/${clip.id}/generate`).send({ note: "Faster" });
    expect(busy.status).toBe(409);
    const early = await request(server).post(`${W}/${clip.id}/render`).send({ quality: "1080p" });
    expect(early.status).toBe(409);

    const cancelled = await request(server).post(`${W}/${clip.id}/cancel`).send({});
    expect(clipViewSchema.parse(cancelled.body).job?.state).toBe("cancelled");
    const list = clipListSchema.parse((await request(server).get(W)).body);
    expect(list.clips.map((c) => c.id)).toEqual([clip.id]);
    const jobs = await request(server).get("/api/v1/jobs");
    expect(jobs.body.jobs[0]).toMatchObject({ kind: "clip_generate", clip: { id: clip.id } });
  });

  it("pages the animations and the jobs, newest first, with totals", async () => {
    await animator("claudeCode");
    const server = app();
    const ids: string[] = [];
    for (const n of [1, 2, 3]) {
      const res = await request(server)
        .post(W)
        .send({ ...BODY, script: `Clip number ${n}.` });
      ids.push(clipViewSchema.parse(res.body).id);
      await db.job.updateMany({ data: { state: "succeeded" } });
    }
    const first = clipListSchema.parse((await request(server).get(`${W}?pageSize=2`)).body);
    expect(first.total).toBe(3);
    expect(first.clips.map((c) => c.title)).toEqual(["Clip number 3", "Clip number 2"]);
    const second = clipListSchema.parse((await request(server).get(`${W}?page=2&pageSize=2`)).body);
    expect(second.clips.map((c) => c.id)).toEqual([ids[0]]);
    expect((await request(server).get(`${W}?pageSize=500`)).status).toBe(422);

    const jobs = await request(server).get("/api/v1/jobs?page=2&pageSize=2").expect(200);
    expect(jobs.body).toMatchObject({ total: 3 });
    expect(jobs.body.jobs).toHaveLength(1);
    const done = await request(server).get("/api/v1/jobs?state=failed").expect(200);
    expect(done.body).toMatchObject({ total: 0, jobs: [] });
  });

  it("renders a generated clip, serves its videos and marks an edited script out of date", async () => {
    await animator("claudeCode");
    const server = app();
    const { id } = clipViewSchema.parse((await request(server).post(W).send(BODY)).body);
    await db.job.updateMany({ data: { state: "succeeded" } });
    await mkdir(join(dataDir, "clips", id), { recursive: true });
    await writeFile(join(dataDir, "clips", id, "preview-r1.mp4"), "preview");
    await writeFile(join(dataDir, "clips", id, "1080p-r1.mp4"), "render");
    await db.clip.update({
      where: { id },
      data: {
        content: {
          preview: `clips/${id}/preview-r1.mp4`,
          madeFrom: { script: BODY.script, seconds: 20, format: "short" },
          renders: [{ quality: "1080p", key: `clips/${id}/1080p-r1.mp4`, revision: 1, bytes: 6, at: new Date().toISOString() }], // prettier-ignore
          revision: 1,
        },
      },
    });
    const clip = clipViewSchema.parse((await request(server).get(`${W}/${id}`)).body);
    expect(clip.preview).toBe(`${W}/${id}/media/preview-r1.mp4`);
    expect(clip.renders).toEqual([expect.objectContaining({ quality: "1080p", current: true })]);
    expect(clip.outOfDate).toBe(false);
    const video = await request(server).get(`${W}/${id}/media/preview-r1.mp4`);
    expect(video.status).toBe(200);
    expect(video.headers["content-type"]).toBe("video/mp4");
    const download = await request(server).get(`${W}/${id}/media/1080p-r1.mp4?download=1`);
    expect(download.headers["content-disposition"]).toContain("Stars-shine-because-they-are-hot-1080p.mp4"); // prettier-ignore
    expect((await request(server).get(`${W}/${id}/media/..%2F..%2Fsecret`)).status).toBe(404);

    const render = await request(server).post(`${W}/${id}/render`).send({ quality: "4k" });
    expect(render.status).toBe(202);
    expect(enqueued.at(-1)).toMatchObject({ kind: "clip_render", clipId: id, quality: "4k" });
    await db.job.updateMany({ data: { state: "succeeded" } });

    const again = await request(server)
      .post(`${W}/${id}/generate`)
      .send({ script: "Stars burn for billions of years.", seconds: 15, note: "Warmer colours" });
    expect(again.status).toBe(202);
    expect(clipViewSchema.parse(again.body)).toMatchObject({ seconds: 15, outOfDate: true });
    expect(enqueued.at(-1)).toMatchObject({ kind: "clip_generate", note: "Warmer colours" });

    await db.job.updateMany({ data: { state: "succeeded" } });
    const removed = await request(server).delete(`${W}/${id}`).expect(200);
    expect(removed.body).toEqual({ freedBytes: "preview".length + "render".length });
    expect((await request(server).get(`${W}/${id}`)).status).toBe(404);
    expect(await db.clip.count({ where: { id } })).toBe(0);
    expect(await new LocalStorage(dataDir).exists(`clips/${id}`)).toBe(false);
    // The job history stays, without the deleted animation.
    expect((await request(server).get("/api/v1/jobs")).body.jobs[0]).toMatchObject({ clip: null });
  });
});
