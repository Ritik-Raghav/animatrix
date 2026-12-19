import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrismaClient, type Database } from "@animatrix/db";
import { libraryViewSchema, type LibraryItem } from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { encodeWav } from "@animatrix/tts";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/library";

/** A short tone, different for each seed, so each file has its own hash. */
const tone = (hz: number) => {
  const rate = 44_100;
  const pcm = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 8000), i * 2); // prettier-ignore
  return encodeWav(pcm, rate);
};

describe("the library against real Postgres (F24)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let dataDir: string;
  const workspaceId = LOCAL_WORKSPACE.id;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    migrate(pg.getConnectionUri());
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await ensureLocalWorkspace(db);
    dataDir = await mkdtemp(join(tmpdir(), "library-"));
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
    await rm(dataDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await db.project.deleteMany();
    await db.asset.deleteMany();
    await db.speech.deleteMany();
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
        events: memoryEventBus(),
        enqueue: () => Promise.resolve(),
      },
    });

  const add = (server: ReturnType<typeof app>, query: Record<string, string>, body: Buffer) =>
    request(server)
      .post(`${W}/sounds?${new URLSearchParams(query).toString()}`)
      .set("Content-Type", "audio/wav")
      .send(body);

  async function asset(name: string, role: "music" | "sfx", licence: object) {
    return db.asset.create({
      data: {
        workspaceId,
        kind: "audio",
        storageKey: `library/sound/${name}.mp3`,
        fileName: `${name}.mp3`,
        mime: "audio/mpeg",
        bytes: 1000n,
        sha256: randomUUID(),
        licence,
        meta: {
          role,
          name,
          duration: 3.2,
          measure: {},
          vocals: null,
          origin: `videos/x/${name}.mp3`,
        },
      },
    });
  }

  it("lists sounds with licences and where each is used, and what the studio made", async () => {
    await asset("whoosh", "sfx", { title: "Whoosh", creator: "LordSonny", page: "https://pixabay.com/sound-effects/whoosh/", licence: "pixabay", attribution: "" }); // prettier-ignore
    await asset("night-drive", "music", { title: "Night Drive", creator: "Someone", page: "https://x.test/", licence: "cc-by", attribution: "" }); // prettier-ignore
    const project = await db.project.create({
      data: { workspaceId, title: "Glass", slug: "glass", steps: { create: [{ kind: "sound", state: "approved" }] } }, // prettier-ignore
      include: { steps: true },
    });
    const artefact = await db.artefact.create({
      data: { stepId: project.steps[0]!.id, kind: "mix" },
    });
    const version = await db.artefactVersion.create({
      data: {
        artefactId: artefact.id,
        n: 1,
        createdBy: "ai",
        content: {
          timingId: randomUUID(),
          animationId: randomUUID(),
          stage: "mix",
          used: [{ name: "whoosh", kind: "sfx", credit: { title: "Whoosh", creator: "LordSonny", page: "", licence: "pixabay", attribution: "" } }], // prettier-ignore
        },
      },
    });
    await db.artefact.update({
      where: { id: artefact.id },
      data: { currentVersionId: version.id },
    });

    const { items } = libraryViewSchema.parse((await request(app()).get(W).expect(200)).body);
    const by = (title: string) => items.find((i) => i.title === title)!;
    expect(by("Whoosh")).toMatchObject({
      type: "sfx",
      byline: "LordSonny",
      origin: "library",
      licence: { id: "pixabay", problem: null },
      credit:
        "Whoosh by LordSonny (Pixabay Content License) https://pixabay.com/sound-effects/whoosh/",
      usedIn: [{ title: "Glass", href: `/projects/${project.id}?step=sound` }],
      removable: false,
    });
    expect(by("Night Drive").licence?.problem).toMatch(/needs the credit line/);
    expect(by("Night Drive").removable).toBe(true);
  });

  it("adds a sound only with a licence the Sound step accepts, once", async () => {
    const server = app();
    const nc = await add(server, { role: "music", title: "Loop", creator: "A", page: "https://x.test/loop", licence: "cc-by-nc", checked: "1" }, tone(220)); // prettier-ignore
    expect(nc.status).toBe(422);
    const unchecked = await add(server, { role: "music", title: "Loop", creator: "A", page: "https://x.test/loop", licence: "pixabay" }, tone(220)); // prettier-ignore
    expect(unchecked.status).toBe(422);

    const res = await add(server, { role: "sfx", title: "Studio Ping", licence: "own" }, tone(440)).expect(201); // prettier-ignore
    const ping = libraryViewSchema.parse(res.body).items.find((i: LibraryItem) => i.title === "Studio Ping")!; // prettier-ignore
    expect(ping).toMatchObject({ type: "sfx", origin: "upload", credit: null, licence: { id: "own" }, removable: true }); // prettier-ignore
    expect(ping.duration).toBeCloseTo(1, 1);
    const stored = await db.asset.findFirstOrThrow({ where: { id: ping.id } });
    expect(stored.meta).toMatchObject({ name: "studio-ping", origin: "upload" });

    const file = await request(server).get(`${W}/sounds/${ping.id}/file?download=1`).expect(200);
    expect(file.headers["content-disposition"]).toContain("studio-ping.wav");

    const again = await add(server, { role: "sfx", title: "Copy", licence: "own" }, tone(440));
    expect(again.status).toBe(409);
    expect(again.body.detail).toContain("Studio Ping");
  });

  it("removes a sound no mix uses, and adding the same file brings it back", async () => {
    const server = app();
    const res = await add(server, { role: "music", title: "Calm Pad", creator: "Me", page: "https://pixabay.com/music/calm/", licence: "pixabay", checked: "1" }, tone(330)).expect(201); // prettier-ignore
    const pad = libraryViewSchema.parse(res.body).items[0]!;
    const removed = libraryViewSchema.parse((await request(server).delete(`${W}/sounds/${pad.id}`).expect(200)).body); // prettier-ignore
    expect(removed.items).toHaveLength(0);
    const back = libraryViewSchema.parse((await add(server, { role: "music", title: "Calm Pad 2", creator: "Me", page: "https://pixabay.com/music/calm/", licence: "pixabay", checked: "1" }, tone(330)).expect(201)).body); // prettier-ignore
    expect(back.items.map((i) => [i.id, i.title])).toEqual([[pad.id, "Calm Pad 2"]]);
  });

  it("searches, filters and pages on the server, with counts and the licence menu", async () => {
    await asset("whoosh", "sfx", { title: "Whoosh", creator: "LordSonny", page: "https://pixabay.com/sound-effects/whoosh/", licence: "pixabay", attribution: "" }); // prettier-ignore
    await asset("rain", "sfx", { title: "Rain", creator: "Ana", page: "https://pixabay.com/sound-effects/rain/", licence: "pixabay", attribution: "" }); // prettier-ignore
    await asset("night-drive", "music", { title: "Night Drive", creator: "Someone", page: "https://x.test/", licence: "cc-by", attribution: "" }); // prettier-ignore
    const server = app();
    const get = async (q: string) =>
      libraryViewSchema.parse((await request(server).get(`${W}?${q}`).expect(200)).body);
    const all = await get("");
    expect(all).toMatchObject({
      total: 3,
      all: 3,
      counts: { music: 1, sfx: 2, voice: 0, video: 0 },
    });
    expect(all.licences.map((l) => l.id).sort()).toEqual(["cc-by", "pixabay"]);
    const effects = await get("type=sfx&pageSize=1&page=2");
    expect(effects).toMatchObject({ total: 2, all: 3, counts: { sfx: 2, music: 0 } });
    expect(effects.items).toHaveLength(1);
    expect((await get("q=lordsonny")).items.map((i) => i.title)).toEqual(["Whoosh"]);
    expect((await get("licence=cc-by")).items.map((i) => i.title)).toEqual(["Night Drive"]);
    expect((await get("licence=studio")).total).toBe(0);
    await request(server).get(`${W}?type=pictures`).expect(422);
  });
});
