import { createPrismaClient, type Database } from "@animatrix/db";
import { channelProfileSchema } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current";

describe("the channel profile against real Postgres (F02)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;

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

  const app = () =>
    createApp({
      logger: silentLogger,
      version: "test",
      mode: "full",
      probes: { database: ok, redis: ok, workers: () => Promise.resolve([]) },
      projects: { db, events: memoryEventBus(), enqueue: () => Promise.resolve() },
    });

  it("F02-T08: saves only its own fields, and the script checks read the same settings", async () => {
    const server = app();
    const voice = { provider: "qwenLocal", voiceId: "aiden" };
    await db.workspace.update({
      where: { id: LOCAL_WORKSPACE.id },
      data: { profile: { voice, dictionary: ["quokka"] } },
    });
    const empty = await request(server).get(`${W}/channel`).expect(200);
    expect(channelProfileSchema.parse(empty.body)).toMatchObject({ audience: "", houseRules: [] });
    const saved = await request(server)
      .put(`${W}/channel`)
      .send({
        audience: "New cooks",
        houseRules: ["Name no brands."],
        spellingVariant: "american",
        minMinutes: 5,
        maxMinutes: 8,
      }) // prettier-ignore
      .expect(200);
    expect(saved.body).toMatchObject({ audience: "New cooks", spellingVariant: "american" });
    const settings = await request(server).get(`${W}/script/settings`).expect(200);
    expect(settings.body).toMatchObject({ spellingVariant: "american", minMinutes: 5, maxMinutes: 8, dictionary: ["quokka"] }); // prettier-ignore

    // Null puts the length back to the format's own range; the rest stays.
    const cleared = await request(server).put(`${W}/channel`).send({ minMinutes: null, maxMinutes: null }).expect(200); // prettier-ignore
    expect(cleared.body).not.toHaveProperty("minMinutes");
    expect(cleared.body).toMatchObject({ audience: "New cooks" });
    const row = await db.workspace.findUniqueOrThrow({ where: { id: LOCAL_WORKSPACE.id } });
    expect(row.profile).toMatchObject({ voice, dictionary: ["quokka"] });

    await request(server).put(`${W}/channel`).send({ minMinutes: 9, maxMinutes: 4 }).expect(422);
  });
});
