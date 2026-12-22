import { createPrismaClient, type Database } from "@animatrix/db";
import { NOTIFICATION_LIST_LIMIT, notificationListSchema } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { ensureLocalWorkspace, LOCAL_WORKSPACE } from "../src/modules/ai/workspace";
import { memoryEventBus } from "../src/modules/projects/events";
import { ok, silentLogger } from "../src/test/helpers";
import { migrate } from "./migrate";

const W = "/api/v1/workspaces/current/notifications";

describe("the bell's notifications against real Postgres (F25)", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  const workspaceId = LOCAL_WORKSPACE.id;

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

  it("F25-T03: lists the latest first, counts every unread one and marks them read", async () => {
    const start = Date.UTC(2026, 11, 20, 9);
    await db.notification.createMany({
      data: Array.from({ length: NOTIFICATION_LIST_LIMIT + 2 }, (_, i) => ({
        workspaceId,
        type: i % 2 ? "failed" : "checkpoint",
        payload: { title: `Event ${i}`, subject: "Glass" },
        dedupeKey: `k${i}`,
        createdAt: new Date(start + i * 60_000),
      })),
    });
    // A row with a payload the app can't read is left out rather than breaking the bell.
    await db.notification.create({
      data: { workspaceId, type: "checkpoint", payload: { nope: 1 }, createdAt: new Date(start - 60_000) }, // prettier-ignore
    });

    const res = await request(app()).get(W).expect(200);
    const list = notificationListSchema.parse(res.body);
    expect(list.notifications).toHaveLength(NOTIFICATION_LIST_LIMIT);
    expect(list.notifications[0]).toMatchObject({ title: `Event ${NOTIFICATION_LIST_LIMIT + 1}`, kind: "failed", read: false, detail: null }); // prettier-ignore
    expect(list.unread).toBe(NOTIFICATION_LIST_LIMIT + 3);

    const one = list.notifications[0]!.id;
    const read = await request(app())
      .post(`${W}/read`)
      .send({ ids: [one] })
      .expect(200);
    expect(read.body).toEqual({ unread: NOTIFICATION_LIST_LIMIT + 2 });
    const again = notificationListSchema.parse((await request(app()).get(W)).body);
    expect(again.notifications[0]).toMatchObject({ id: one, read: true });

    await request(app()).post(`${W}/read`).send({}).expect(200, { unread: 0 });
    expect(await db.notification.count({ where: { readAt: null } })).toBe(0);
  });

  it("rejects ids that aren't notification ids and unknown workspaces", async () => {
    await request(app())
      .post(`${W}/read`)
      .send({ ids: ["nope"] })
      .expect(422);
    await request(app()).post(`${W}/read`).send({ ids: [] }).expect(422);
    await request(app()).get("/api/v1/workspaces/other/notifications").expect(404);
  });
});
