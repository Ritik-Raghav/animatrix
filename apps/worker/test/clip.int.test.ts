import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentRequest, LlmAdapter, LlmProviderId } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import { clipContentSchema, QUEUE_PREFIX, type LlmJobData } from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";

/** A portrait star timed to the estimated word "shine". */
const scene = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {Shot} from '@kit/shots';
import {NEON} from '@kit/look';
import {prog} from '@kit/anim';
import {STAGE, W} from './timing';

export const SHOTS: Shot[] = [
  {id: 'star', from: 0, look: NEON, render: (f) => (
    <AbsoluteFill style={{background: NEON.skyTop}}>
      <svg viewBox={'0 0 ' + STAGE.w + ' ' + STAGE.h} width="100%" height="100%" style={{position: 'absolute'}}>
        <circle cx={540} cy={800} r={120 + 200 * prog(f, W('s01', 'shine'), 40)} fill={NEON.real} />
      </svg>
    </AbsoluteFill>
  )},
];

export const Pending: React.FC = () => <AbsoluteFill style={{background: '#000'}} />;
`;

const agentCalls: AgentRequest[] = [];
const animator = (provider: LlmProviderId): LlmAdapter =>
  ({
    provider,
    runAgent: (req: AgentRequest) => {
      agentCalls.push(req);
      writeFileSync(join(req.cwd, "src/Video.tsx"), scene);
      return Promise.resolve({
        text: "A star swells on “shine”.",
        model: req.model,
        finishReason: "stop",
        usage: { inputTokens: 1000, outputTokens: 4000 },
      });
    },
  }) as unknown as LlmAdapter;

describe.skipIf(!process.env.ANIMATRIX_CHROME)("Standalone animation (Animation section)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let connection: Redis;
  const queues: Record<"llm" | "render", { queue: Queue<LlmJobData>; events: QueueEvents }> =
    {} as never;
  const dataDir = mkdtempSync(join(tmpdir(), "animatrix-clip-"));

  beforeAll(async () => {
    [pg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:17-alpine").start(),
      new GenericContainer("redis:7-alpine").withExposedPorts(6379).start(),
    ]);
    execFileSync("bun", ["x", "prisma", "migrate", "deploy"], {
      cwd: fileURLToPath(new URL("../../../packages/db", import.meta.url)),
      env: { ...process.env, DATABASE_URL: pg.getConnectionUri() },
      stdio: "pipe",
    });
    db = createPrismaClient({ connectionString: pg.getConnectionUri() });
    await db.workspace.create({ data: { id: WORKSPACE, name: "Local studio" } });
    const account = await db.providerCredential.create({
      data: { workspaceId: WORKSPACE, kind: "llm", provider: "claudeCode", label: "Claude Code" },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: WORKSPACE,
        stage: "scenes",
        providerCredentialId: account.id,
        model: "opus",
        fallbackOrder: 0,
      },
    });
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-clip",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: animator,
        files: { dataDir, chrome: process.env.ANIMATRIX_CHROME ?? null },
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    for (const name of ["llm", "render"] as const) {
      queues[name] = {
        queue: new Queue(name, { connection, prefix: QUEUE_PREFIX }),
        events: new QueueEvents(name, { connection, prefix: QUEUE_PREFIX }),
      };
      await queues[name].events.waitUntilReady();
    }
  }, 120_000);

  afterAll(async () => {
    for (const q of Object.values(queues)) {
      await q.events.close();
      await q.queue.close();
    }
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
    rmSync(dataDir, { recursive: true, force: true });
  });

  async function run(name: "llm" | "render", data: LlmJobData & { clipId: string }) {
    await db.job.create({ data: { id: data.jobId, clipId: data.clipId, queue: name, kind: data.kind } }); // prettier-ignore
    const job = await queues[name].queue.add(data.kind, data, { jobId: data.jobId, attempts: 1 });
    await job.waitUntilFinished(queues[name].events, 300_000);
    return db.job.findUniqueOrThrow({ where: { id: data.jobId } });
  }

  it("writes the scenes from a script and a length, previews them, then renders 1080p", async () => {
    const clip = await db.clip.create({
      data: {
        workspaceId: WORKSPACE,
        title: "Stars shine",
        script: "Stars shine because they are hot.",
        seconds: 3,
        format: "short",
        content: {},
      },
    });
    const generated = await run("llm", {
      kind: "clip_generate",
      jobId: randomUUID(),
      workspaceId: WORKSPACE,
      clipId: clip.id,
      allowCli: true,
    });
    expect(generated.state).toBe("succeeded");
    expect(agentCalls).toHaveLength(1);
    expect(agentCalls[0]).toMatchObject({ writable: ["src"], commands: ["./tools/check", "./tools/still", "./tools/audit"] }); // prettier-ignore
    expect(agentCalls[0]!.prompt).toContain("A standalone animation");
    expect(agentCalls[0]!.prompt).toContain("s01 (0:00.5–0:02.5): Stars shine because they are hot."); // prettier-ignore
    const dir = agentCalls[0]!.cwd;
    expect(readFileSync(join(dir, "src/timing.ts"), "utf8")).toContain("VERTICAL = true");

    let content = clipContentSchema.parse((await db.clip.findUniqueOrThrow({ where: { id: clip.id } })).content); // prettier-ignore
    expect(content).toMatchObject({ revision: 1, errors: [], audit: [], summary: "A star swells on “shine”." }); // prettier-ignore
    expect(content.madeFrom).toEqual({ script: clip.script, seconds: 3, format: "short" });
    const probe = (file: string) => execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,nb_frames", "-of", "csv=p=0", file]).toString(); // prettier-ignore
    expect(probe(join(dataDir, content.preview!))).toContain("h264,540,960,180");
    expect(await db.usageRecord.count({ where: { jobId: generated.id } })).toBe(1);

    const rendered = await run("render", {
      kind: "clip_render",
      jobId: randomUUID(),
      workspaceId: WORKSPACE,
      clipId: clip.id,
      quality: "1080p",
    });
    expect(rendered.state).toBe("succeeded");
    content = clipContentSchema.parse((await db.clip.findUniqueOrThrow({ where: { id: clip.id } })).content); // prettier-ignore
    expect(content.renders).toEqual([expect.objectContaining({ quality: "1080p", revision: 1 })]);
    const file = join(dataDir, content.renders[0]!.key);
    expect(statSync(file).size).toBe(content.renders[0]!.bytes);
    expect(probe(file)).toContain("h264,1080,1920,180");
    expect(probe(file)).toContain("aac");
  }, 600_000);
});
