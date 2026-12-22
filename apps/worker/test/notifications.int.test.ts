import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPrismaClient, type Database } from "@animatrix/db";
import { notificationViewSchema, type StudioEvent } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { notificationKind, notifyingPublisher } from "../src/notifications";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";

describe("notifications from job outcomes (F25) against real Postgres", () => {
  let pg: StartedPostgreSqlContainer;
  let db: Database;
  let projectId: string;
  let clipId: string;
  const sent: StudioEvent[] = [];
  let publish: ReturnType<typeof notifyingPublisher>;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:17-alpine").start();
    execFileSync("bun", ["x", "prisma", "migrate", "deploy"], {
      cwd: fileURLToPath(new URL("../../../packages/db", import.meta.url)),
      env: { ...process.env, DATABASE_URL: pg.getConnectionUri() },
      stdio: "pipe",
    });
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await db.workspace.create({ data: { id: WORKSPACE, name: "Local studio" } });
    const project = await db.project.create({
      data: { workspaceId: WORKSPACE, title: "Why Is the Sky Dark at Night?", slug: "dark-sky" },
    });
    projectId = project.id;
    const clip = await db.clip.create({
      data: { workspaceId: WORKSPACE, title: "A star swells", script: "Shine.", seconds: 5, content: {} }, // prettier-ignore
    });
    clipId = clip.id;
    publish = notifyingPublisher(db, (_w, event) => {
      sent.push(event);
      return Promise.resolve();
    });
  });

  afterAll(async () => {
    await db?.$disconnect();
    await pg?.stop();
  });

  beforeEach(async () => {
    sent.length = 0;
    await db.notification.deleteMany();
  });

  const job = (id: string, error?: unknown) =>
    db.job.create({
      data: { id, queue: "llm", kind: "step", state: error ? "failed" : "succeeded", ...(error ? { error } : {}) }, // prettier-ignore
    });

  it("F25-T01: a step ready for review makes one notification, never two", async () => {
    await job("j-script");
    const event: StudioEvent = { type: "step", projectId, jobId: "j-script", step: "script", state: "awaiting_review" }; // prettier-ignore
    await publish(WORKSPACE, event);
    await publish(WORKSPACE, event);

    const rows = await db.notification.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ workspaceId: WORKSPACE, type: "checkpoint", readAt: null });
    expect(rows[0]!.payload).toMatchObject({ title: "Script ready for review", subject: "Why Is the Sky Dark at Night?", projectId, step: "script" }); // prettier-ignore
    // The step event goes out each time; the notification event only once.
    const announced = sent.filter((e) => e.type === "notification");
    expect(sent.filter((e) => e.type === "step")).toHaveLength(2);
    expect(announced).toHaveLength(1);
    expect(notificationViewSchema.parse(announced[0]!.notification)).toMatchObject({ kind: "checkpoint", read: false }); // prettier-ignore
  });

  it("names a finished render and a failure with its message", async () => {
    await job("j-render");
    await job("j-sound", { code: "provider", message: "Claude Code isn't signed in. Run claude login, then try again." }); // prettier-ignore
    await publish(WORKSPACE, { type: "step", projectId, jobId: "j-render", step: "render", state: "awaiting_review" }); // prettier-ignore
    await publish(WORKSPACE, { type: "step", projectId, jobId: "j-sound", step: "sound", state: "failed" }); // prettier-ignore

    const rows = await db.notification.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.type)).toEqual(["render", "failed"]);
    expect(rows[0]!.payload).toMatchObject({ title: "Render finished" });
    expect(rows[1]!.payload).toMatchObject({ title: "Sound failed", detail: "Claude Code isn't signed in. Run claude login, then try again." }); // prettier-ignore
  });

  it("covers standalone animations, and ignores progress, starts and deleted items", async () => {
    await job("j-clip");
    await publish(WORKSPACE, { type: "clip", clipId, jobId: "j-clip", state: "running", progress: 40 }); // prettier-ignore
    await publish(WORKSPACE, { type: "clip", clipId, jobId: "j-clip", state: "running" });
    await publish(WORKSPACE, { type: "clip", clipId, jobId: "j-clip", state: "succeeded" });
    await db.clip.update({ where: { id: clipId }, data: { deletedAt: new Date() } });
    await job("j-clip-2");
    await publish(WORKSPACE, { type: "clip", clipId, jobId: "j-clip-2", state: "succeeded" });

    const rows = await db.notification.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.payload).toMatchObject({ title: "Animation ready", subject: "A star swells", clipId }); // prettier-ignore
    await db.clip.update({ where: { id: clipId }, data: { deletedAt: null } });
  });

  it("never fails the job when the notification can't be written", async () => {
    const broken = notifyingPublisher(
      { job: { findUnique: () => Promise.reject(new Error("db down")) } } as unknown as Database,
      () => Promise.resolve(),
    );
    await expect(
      broken(WORKSPACE, { type: "step", projectId, jobId: "x", step: "script", state: "failed" }),
    ).resolves.toBeUndefined();
  });

  it("only job outcomes count", () => {
    expect(
      notificationKind({ type: "step", projectId, step: "script", state: "awaiting_review" }),
    ).toBeNull(); // no job: a user action // prettier-ignore
    expect(notificationKind({ type: "queue" })).toBeNull();
    expect(notificationKind({ type: "speech", speechId: clipId, jobId: "j", state: "failed" })).toBe("failed"); // prettier-ignore
    expect(notificationKind({ type: "step", projectId, jobId: "j", step: "voice", state: "running" })).toBeNull(); // prettier-ignore
  });
});
