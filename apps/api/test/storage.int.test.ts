import { randomUUID } from "node:crypto";
import { mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, type Database } from "@animatrix/db";
import { diskViewSchema } from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/storage";

describe("the Storage page against real Postgres and a real data folder", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let dataDir: string;
  let store: LocalStorage;
  const workspaceId = LOCAL_WORKSPACE.id;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
    dataDir = await mkdtemp(join(tmpdir(), "storage-"));
    store = new LocalStorage(dataDir);
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
    await rm(dataDir, { recursive: true, force: true });
  });

  const app = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      projects: { db, storage: store, events: memoryEventBus(), enqueue: () => Promise.resolve() },
    });

  async function sound(name: string, removed: boolean) {
    const key = `library/sound/${name}.mp3`;
    await db.asset.create({
      data: {
        workspaceId,
        kind: "audio",
        storageKey: key,
        fileName: `${name}.mp3`,
        mime: "audio/mpeg",
        bytes: 5n,
        sha256: randomUUID(),
        deletedAt: removed ? new Date() : null,
        meta: { role: "sfx", name, duration: 1, measure: {}, vocals: null, origin: "upload" },
      },
    });
    return key;
  }

  it("measures each item and the leftovers, pages the list, and cleans up only leftovers", async () => {
    const project = await db.project.create({
      data: { workspaceId, title: "Glass", slug: "glass", steps: { create: [{ kind: "sound", state: "approved" }] } }, // prettier-ignore
      include: { steps: true },
    });
    // An earlier mix used "kept": its file stays even though the sound was removed.
    const artefact = await db.artefact.create({ data: { stepId: project.steps[0]!.id, kind: "mix" } }); // prettier-ignore
    await db.artefactVersion.create({
      data: {
        artefactId: artefact.id,
        n: 1,
        content: { used: [{ name: "kept" }] },
        createdBy: "ai",
      },
    });
    const clip = await db.clip.create({
      data: { workspaceId, title: "Stars", script: "Stars shine.", seconds: 10, format: "short" },
    });
    const speech = await db.speech.create({
      data: { workspaceId, title: "Hello", text: "Hello there.", content: {} },
    });
    const gone = randomUUID();

    await store.put(`voice/${project.id}/b1/narration.wav`, "x".repeat(10));
    await store.put(`render/${project.id}/j1/master.mp4`, "x".repeat(20));
    await store.put(`clips/${clip.id}/4k-r1.mp4`, "x".repeat(40));
    await store.put(`speech/${speech.id}/b1/narration.wav`, "x".repeat(6));
    await store.put(`render/${gone}/j1/master.mp4`, "x".repeat(7)); // a deleted project's
    await store.put(`clips/${gone}/preview-r1.mp4`, "x".repeat(3)); // a deleted animation's
    await store.put(await sound("pad", false), "x".repeat(4));
    await store.put(await sound("old", true), "x".repeat(5)); // removed, no mix mentions it
    await store.put(await sound("kept", true), "x".repeat(2));
    await store.put("library/sound/upload-stray", "x".repeat(11));
    const hoursAgo = new Date(Date.now() - 2 * 3600_000);
    await utimes(store.path("library/sound/upload-stray"), hoursAgo, hoursAgo);
    await store.put("library/sound/upload-saving", "x".repeat(1)); // an upload still being saved
    await store.put("voice-runtime/env/python", "x".repeat(8));
    await store.put("ollama/model.bin", "x".repeat(9));

    const server = app();
    const view = diskViewSchema.parse((await request(server).get(W).expect(200)).body);
    const by = Object.fromEntries(view.categories.map((c) => [c.id, c.bytes]));
    expect(by).toEqual({ projects: 30, animations: 40, speech: 6, library: 7, voice: 8, leftovers: 26, other: 9 }); // prettier-ignore
    expect(view.used).toBe(126);
    expect(view.folder).toBe(store.root);
    expect(view.leftovers).toEqual({ bytes: 26, folders: 2, files: 2 });
    expect(view.items.map((i) => [i.kind, i.title, i.bytes])).toEqual([
      ["animation", "Stars", 40],
      ["project", "Glass", 30],
      ["speech", "Hello", 6],
    ]);
    expect(view.items[1]!.parts).toEqual([
      { label: "Voice", bytes: 10 },
      { label: "Renders", bytes: 20 },
    ]);
    const second = diskViewSchema.parse((await request(server).get(`${W}?page=2&pageSize=1`)).body);
    expect(second).toMatchObject({ total: 3, items: [{ title: "Glass" }] });

    const cleaned = await request(server).post(`${W}/clean`).send({}).expect(200);
    expect(cleaned.body).toEqual({ freedBytes: 26 });
    for (const key of [
      `render/${gone}`,
      `clips/${gone}`,
      "library/sound/old.mp3",
      "library/sound/upload-stray",
    ])
      // prettier-ignore
      expect(await store.exists(key)).toBe(false);
    for (const key of [
      `render/${project.id}/j1/master.mp4`,
      `clips/${clip.id}/4k-r1.mp4`,
      "library/sound/pad.mp3",
      "library/sound/kept.mp3",
      "library/sound/upload-saving",
      "ollama/model.bin",
    ])
      // prettier-ignore
      expect(await store.exists(key)).toBe(true);
    expect((await db.asset.findMany({ orderBy: { fileName: "asc" } })).map((a) => a.fileName)).toEqual(["kept.mp3", "pad.mp3"]); // prettier-ignore
    const after = diskViewSchema.parse((await request(server).get(W)).body);
    expect(after.leftovers).toEqual({ bytes: 0, folders: 0, files: 0 });
  });
});
