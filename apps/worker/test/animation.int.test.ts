import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentRequest, LlmAdapter, LlmProviderId } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  animationSchema,
  initialStates,
  makeTimeline,
  QUEUE_PREFIX,
  STEP_KINDS,
  timingDefaults,
  type LlmJobData,
} from "@animatrix/shared";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "../src/runtime";

const WORKSPACE = "00000000-0000-7000-8000-000000000001";

/** The first draft overlaps two labels; once the audit's findings come back, it fixes them. */
const scene = (fixed: boolean) => `import React from 'react';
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
        <text x={540} y={1500} textAnchor="middle" fontFamily={NEON.display} fontWeight={900} fontSize={110} fill={NEON.ink}>SHINE</text>
        <text x={${fixed ? 540 : 560}} y={${fixed ? 1700 : 1510}} textAnchor="middle" fontFamily={NEON.display} fontWeight={900} fontSize={110} fill={NEON.seen}>HOT</text>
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
      // It may only write in src/; Animatrix restores everything else afterwards.
      writeFileSync(join(req.cwd, "src/Video.tsx"), scene(req.prompt.includes("Layout audit")));
      writeFileSync(join(req.cwd, "src/Root.tsx"), "broken on purpose");
      return Promise.resolve({
        text: "A star grows on “shine”.",
        model: req.model,
        finishReason: "stop",
        usage: { inputTokens: 1000, outputTokens: 4000 },
      });
    },
  }) as unknown as LlmAdapter;

describe.skipIf(!process.env.ANIMATRIX_CHROME)("Animation on the llm queue (F16)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<LlmJobData>;
  let events: QueueEvents;
  let connection: Redis;
  const dataDir = mkdtempSync(join(tmpdir(), "animatrix-animation-"));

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
      workerId: "w-animation",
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
    queue = new Queue("llm", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("llm", { connection, prefix: QUEUE_PREFIX });
    await events.waitUntilReady();
  }, 120_000);

  afterAll(async () => {
    await events?.close();
    await queue?.close();
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("F16-T15: writes a batch, revises it against the layout audit and renders the preview", async () => {
    const states = initialStates();
    const project = await db.project.create({
      data: {
        workspaceId: WORKSPACE,
        title: "Why stars shine",
        slug: randomUUID(),
        brief: { topic: "Stars", hook: "", format: "short" },
        steps: {
          create: STEP_KINDS.map((kind) => ({
            kind,
            state: STEP_KINDS.indexOf(kind) < STEP_KINDS.indexOf("scenes") ? "approved" : states[kind], // prettier-ignore
          })),
        },
      },
      include: { steps: true },
    });
    const step = (kind: string) => project.steps.find((s) => s.kind === kind)!;
    async function save(kind: "script" | "voice" | "timeline" | "styleframes", content: object) {
      const artefact = await db.artefact.create({ data: { kind, stepId: step(kind).id } });
      const v = await db.artefactVersion.create({
        data: { artefactId: artefact.id, createdBy: "ai", n: 1, content },
      });
      await db.artefact.update({ where: { id: artefact.id }, data: { currentVersionId: v.id } });
      return v.id;
    }
    const line = (text: string) => ({
      id: randomUUID(),
      section: "Cold open",
      text,
      visual: "A star swells",
      job: "surprise",
      facts: [],
      transition: false,
      surprise: true,
      opens: "",
      closes: "",
    });
    const script = { researchVersion: randomUUID(), lines: [line("Stars shine."), line("They burn.")] }; // prettier-ignore
    await save("script", script);
    const buildId = randomUUID();
    const audio = {
      buildId,
      duration: 4,
      lines: script.lines.map((l, i) => ({
        id: l.id,
        start: i * 2,
        duration: 1.8,
        words: [{ w: i ? "burn" : "shine", s: 0.3, e: 0.9 }],
        warnings: [],
      })),
    };
    await save("voice", { buildId });
    const timingId = await save("timeline", makeTimeline(audio, script, timingDefaults(audio)));
    const layers = Array.from({ length: 3 }, () => ({ d: "M10 10L100 20L90 80Z", colour: "accent", stroke: 0 })); // prettier-ignore
    await save("styleframes", {
      timingId,
      look: "mixed",
      direction: "Gold stars",
      colours: { background: "#04070F", primary: "#33D4F2", accent: "#FFB238", text: "#F2F5FB", secondary: "#FF4F9E", shadow: "#13265A" }, // prettier-ignore
      models: [{ name: "Star", layers }],
      boards: [0, 2].map((start, i) => ({
        title: "Star",
        label: "",
        motion: "push",
        treatment: "neon",
        objects: [{ model: 0, x: 50, y: 50, size: 60, angle: 0 }],
        start,
        lineId: script.lines[i]!.id,
        keyframe: true,
        comment: "",
        review: "approved",
      })),
    });
    const master = join(dataDir, `voice/${project.id}/${buildId}/narration.wav`);
    mkdirSync(join(master, ".."), { recursive: true });
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=4", "-ar", "48000", "-ac", "2", master]); // prettier-ignore

    const scenes = await db.step.update({ where: { id: step("scenes").id }, data: { state: "queued" } }); // prettier-ignore
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId: scenes.id, queue: "llm", kind: "step_run" } });
    const job = await queue.add(
      "step_run",
      { kind: "step_run", step: "scenes", stepId: scenes.id, jobId, projectId: project.id, workspaceId: WORKSPACE, allowCli: true }, // prettier-ignore
      { jobId, attempts: 1 },
    );
    await job.waitUntilFinished(events, 300_000);

    // The writer worked in its own folder, with only src/ writable and the three tools.
    expect(agentCalls).toHaveLength(2);
    expect(agentCalls[0]).toMatchObject({ writable: ["src"], commands: ["./tools/check", "./tools/still", "./tools/audit"] }); // prettier-ignore
    expect(agentCalls[1]!.prompt).toContain('TEXT×TEXT "SHINE" ↔ "HOT"');
    const dir = agentCalls[0]!.cwd;
    expect(readFileSync(join(dir, "src/Root.tsx"), "utf8")).toContain("Fixed by Animatrix");
    const v = await db.artefactVersion.findFirstOrThrow({ where: { artefact: { stepId: scenes.id } } }); // prettier-ignore
    const animation = animationSchema.parse(v.content);
    expect(animation.batches).toHaveLength(1);
    const [batch] = animation.batches;
    expect(batch).toMatchObject({ review: "review", audit: [], errors: [], revision: 1, summary: "A star grows on “shine”." }); // prettier-ignore
    const preview = join(dataDir, batch!.preview!);
    expect(statSync(preview).size).toBeGreaterThan(1000);
    const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,nb_frames", "-of", "csv=p=0", preview]).toString(); // prettier-ignore
    expect(probe).toContain(`h264,540,960,${animation.totalFrames}`);
    expect(probe).toContain("aac");
    expect((await db.step.findUniqueOrThrow({ where: { id: scenes.id } })).state).toBe("awaiting_review"); // prettier-ignore
  }, 300_000);
});
