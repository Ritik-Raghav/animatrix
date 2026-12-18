import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentRequest, LlmAdapter, LlmProviderId } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  animationBatches,
  initialStates,
  makeTimeline,
  QUEUE_PREFIX,
  soundSchema,
  renderSchema,
  STEP_KINDS,
  timingDefaults,
  videoClock,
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
const python = process.env.PIPELINE_PYTHON ?? "";
const pipelineDir = resolve(
  fileURLToPath(new URL("../../../services/pipeline-py", import.meta.url)),
);
const ready = (() => {
  try {
    execFileSync(python, ["-c", "import numpy, scipy, soundfile, librosa"], { stdio: "ignore" });
    execFileSync("bwrap", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const calls: AgentRequest[] = [];
let stopped = false;
const designer = (provider: LlmProviderId): LlmAdapter =>
  ({
    provider,
    runAgent: (req: AgentRequest, signal?: AbortSignal) => {
      calls.push(req);
      // A designer that works until it's stopped: Cancel must stop it.
      if (req.prompt.includes("Work until cancelled"))
        return new Promise((_, reject) =>
          signal?.addEventListener("abort", () => {
            stopped = true;
            reject(new Error("stopped"));
          }),
        );
      // Fixed once the checks name the missing sound, and kept fixed after.
      const second = calls.some((c) => c.prompt.includes("aren't in the library"));
      if (process.env.DEBUG_SOUND) console.warn("CALL", calls.length, req.prompt.slice(-600));
      const sound = join(req.cwd, "sound");
      writeFileSync(join(sound, "PLAN.md"), "# Sound plan\n\n| Act | Mood |\n|---|---|\n| Cold open | a soft pad |\n"); // prettier-ignore
      // A synthesis, run through the same tool the real designer uses.
      writeFileSync(join(sound, "synth/sparkle.py"), 'from synth_kit import *\nsave("sparkle", bell(1760, dur=0.8), rev=(0.8, 0.15))\n'); // prettier-ignore
      execFileSync(join(req.cwd, "tools/synth"), ["sparkle"], { cwd: req.cwd, stdio: "pipe" });
      writeFileSync(
        join(sound, "sfx_cues.json"),
        JSON.stringify({
          duck_db: 6,
          hits: [
            { sfx: "tick", at: "s01:shine", lvl: -24 },
            { sfx: second ? "sparkle" : "missing-boom", at: "s02:burn", lvl: -26, align: "peak" },
          ],
        }),
      );
      writeFileSync(
        join(sound, "music_cues.json"),
        JSON.stringify({ duck_db: 7, ceiling_db: 18, regions: [{ file: "pad", from: "s01", to: "end", lvl: -18, fade_in: 0.3, fade_out: 0.5 }] }), // prettier-ignore
      );
      writeFileSync(
        join(sound, "picks.json"),
        JSON.stringify([{ kind: "sfx", need: "A distant thunder roll", title: "Thunder", creator: "carthny", page: "https://pixabay.com/sound-effects/nature-thunder-28387/", why: "real thunder" }]), // prettier-ignore
      );
      return Promise.resolve({ text: "A soft pad, a tick on “shine” and a sparkle on “burn”.", model: req.model, finishReason: "stop", usage: { inputTokens: 900, outputTokens: 3000 } }); // prettier-ignore
    },
  }) as unknown as LlmAdapter;

describe.skipIf(!ready)("Sound on the llm queue (F17)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<LlmJobData>;
  let events: QueueEvents;
  let connection: Redis;
  const dataDir = mkdtempSync(join(tmpdir(), "animatrix-sound-"));
  const tone = (path: string, seconds: number, freq: number, volume: number) => {
    mkdirSync(join(path, ".."), { recursive: true });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=${freq}:duration=${seconds}`, "-af", `volume=${volume}`, "-ar", "48000", "-ac", "2", path]); // prettier-ignore
  };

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
      data: { workspaceId: WORKSPACE, stage: "sound", providerCredentialId: account.id, model: "opus", fallbackOrder: 0 }, // prettier-ignore
    });
    for (const [name, role, freq, seconds] of [
      ["tick", "sfx", 2600, 0.25],
      ["pad", "music", 330, 20],
    ] as const) {
      // prettier-ignore
      const key = `library/sound/${name}.wav`;
      tone(join(dataDir, key), seconds, freq, 0.3);
      await db.asset.create({
        data: {
          workspaceId: WORKSPACE,
          kind: "audio",
          storageKey: key,
          fileName: `${name}.wav`,
          mime: "audio/wav",
          bytes: BigInt(statSync(join(dataDir, key)).size),
          sha256: randomUUID().replace(/-/g, ""),
          licence: { title: name, creator: "Test", page: `https://pixabay.com/${name}/`, licence: "pixabay", attribution: "" }, // prettier-ignore
          meta: { role, name, duration: seconds, measure: {}, vocals: role === "music" ? { found: false, heard: "" } : null, origin: "test" }, // prettier-ignore
        },
      });
    }
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: process.env.LOG_LEVEL ?? "silent" }),
      version: "test",
      workerId: "w-sound",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: designer,
        files: { dataDir, chrome: process.env.ANIMATRIX_CHROME ?? null, python, pipelineDir },
        cancelPollMs: 200,
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue("llm", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("llm", { connection, prefix: QUEUE_PREFIX });
    await events.waitUntilReady();
  }, 180_000);

  afterAll(async () => {
    await events?.close();
    await queue?.close();
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("F17-T10: plans, synthesises in the sandbox, fixes a missing sound and mixes to target", async () => {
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
            state: STEP_KINDS.indexOf(kind) < STEP_KINDS.indexOf("sound") ? "approved" : states[kind], // prettier-ignore
          })),
        },
      },
      include: { steps: true },
    });
    const step = (kind: string) => project.steps.find((s) => s.kind === kind)!;
    async function save(
      kind: "script" | "voice" | "timeline" | "styleframes" | "scenes",
      content: object,
    ) {
      const artefact = await db.artefact.create({ data: { kind, stepId: step(kind).id } });
      const v = await db.artefactVersion.create({ data: { artefactId: artefact.id, createdBy: "ai", n: 1, content } }); // prettier-ignore
      await db.artefact.update({ where: { id: artefact.id }, data: { currentVersionId: v.id } });
      return v.id;
    }
    const line = (text: string) => ({ id: randomUUID(), section: "Cold open", text, visual: "A star", job: "surprise", facts: [], transition: false, surprise: true, opens: "", closes: "" }); // prettier-ignore
    const script = { researchVersion: randomUUID(), lines: [line("Stars shine."), line("They burn.")] }; // prettier-ignore
    await save("script", script);
    const buildId = randomUUID();
    const audio = {
      buildId,
      duration: 4,
      lines: script.lines.map((l, i) => ({ id: l.id, start: i * 2, duration: 1.8, words: [{ w: i ? "burn" : "shine", s: 0.3, e: 0.9 }], warnings: [] })), // prettier-ignore
    };
    await save("voice", { buildId });
    const timeline = makeTimeline(audio, script, timingDefaults(audio));
    const timingId = await save("timeline", timeline);
    tone(join(dataDir, `voice/${project.id}/${buildId}/narration.wav`), 4, 180, 0.4);
    const clock = videoClock(timeline, "short");
    const [range] = animationBatches(clock, "short");
    const preview = `animation/${project.id}/batch1-r1.mp4`;
    mkdirSync(join(dataDir, `animation/${project.id}`), { recursive: true });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=size=540x960:rate=60`, "-frames:v", String(clock.totalFrames), "-c:v", "libx264", "-pix_fmt", "yuv420p", join(dataDir, preview)]); // prettier-ignore
    await save("scenes", {
      timingId,
      framesId: randomUUID(),
      fps: 60,
      totalFrames: clock.totalFrames,
      batches: [{ ...range!, review: "approved", preview, audit: [], errors: [], comments: [], summary: "Stars.", revision: 1 }], // prettier-ignore
    });

    const sound = await db.step.update({ where: { id: step("sound").id }, data: { state: "queued" } }); // prettier-ignore
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId: sound.id, queue: "llm", kind: "step_run" } });
    const job = await queue.add(
      "step_run",
      { kind: "step_run", step: "sound", stepId: sound.id, jobId, projectId: project.id, workspaceId: WORKSPACE, allowCli: true }, // prettier-ignore
      { jobId, attempts: 1 },
    );
    await job.waitUntilFinished(events, 300_000);

    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls[0]).toMatchObject({ writable: ["sound"], webSearch: true });
    expect(calls[1]!.prompt).toContain("missing-boom");
    const v = await db.artefactVersion.findFirstOrThrow({ where: { artefact: { stepId: sound.id } } }); // prettier-ignore
    const result = soundSchema.parse(v.content);
    expect(result.stage).toBe("picks");
    expect(result.picks).toMatchObject([{ need: "A distant thunder roll", state: "proposed", licence: "pixabay" }]); // prettier-ignore
    expect(result.used.map((u) => [u.name, u.credit.licence]).sort()).toEqual([["pad", "pixabay"], ["sparkle", "own"], ["tick", "pixabay"]]); // prettier-ignore
    expect(Math.abs(result.mix!.lufs + 14)).toBeLessThanOrEqual(0.5);
    expect(result.mix!.tp).toBeLessThanOrEqual(-1);
    const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,nb_frames", "-of", "csv=p=0", join(dataDir, result.mix!.preview!)]).toString(); // prettier-ignore
    expect(probe).toContain(`video,${clock.totalFrames}`);
    expect(probe).toContain("audio");
    // The library's effect got measured once and kept.
    const tick = await db.asset.findFirstOrThrow({ where: { fileName: "tick.wav" } });
    expect((tick.meta as { measure: { m_max?: number } }).measure.m_max).toBeGreaterThan(-60);
  }, 300_000);

  it.skipIf(!process.env.ANIMATRIX_CHROME)(
    "F18-T01: resume a portrait render, mux the mix and check the encoded picture",
    async () => {
      const project = await db.project.findFirstOrThrow({ include: { steps: true } });
      const sound = project.steps.find((s) => s.kind === "sound")!;
      const v = await db.artefactVersion.findFirstOrThrow({
        where: { artefact: { stepId: sound.id } },
      });
      const result = soundSchema.parse(v.content);
      await db.artefactVersion.update({
        where: { id: v.id },
        data: { content: { ...result, stage: "mix", picks: [] } },
      });
      await db.step.update({ where: { id: sound.id }, data: { state: "approved" } });
      const step = project.steps.find((s) => s.kind === "render")!;
      writeFileSync(
        join(dataDir, "animation", project.id, "workspace/src/Video.tsx"),
        `
 import React from "react";
 import {NEON} from "@kit/look";
 export const SHOTS=[{id:"test",look:NEON,from:0,render:(f:number)=><svg width="100%" height="100%" viewBox="0 0 1080 1920"><rect fill="navy" width="1080" height="1920"/><circle fill="gold" r="90" cx={120+f*2} cy="900"/><text x="100" y="300" fill="white" fontSize="55">Stars</text></svg>}];
 export const Pending=()=>null;`,
      );
      const renders = new Queue<LlmJobData>("render", { connection, prefix: QUEUE_PREFIX });
      const done = new QueueEvents("render", { connection, prefix: QUEUE_PREFIX });
      try {
        await done.waitUntilReady();
        for (const reused of [0, 8]) {
          const jobId = randomUUID();
          await db.step.update({ where: { id: step.id }, data: { state: "queued" } });
          await db.job.create({
            data: { id: jobId, stepId: step.id, queue: "render", kind: "step_run" },
          });
          const job = await renders.add(
            "step_run",
            {
              kind: "step_run",
              step: "render",
              preset: "1080p30",
              stepId: step.id,
              jobId,
              projectId: project.id,
              workspaceId: WORKSPACE,
            },
            { jobId },
          );
          await job.waitUntilFinished(done, 420000);
          const version = await db.artefactVersion.findFirstOrThrow({
            where: { artefact: { stepId: step.id } },
            orderBy: { n: "desc" },
          });
          const report = renderSchema.parse(version.content);
          expect(report).toMatchObject({ reused, width: 1080, height: 1920, fps: 30 });
          expect(report.checks.filter((c) => c.status === "fail")).toEqual([]);
          expect(report.checks.find((c) => c.name === "On-screen spelling")?.detail).toContain(
            "1 distinct",
          );
        }
      } finally {
        await done.close();
        await renders.close();
      }
    },
    900000,
  );
  it("F23-T02: Cancel stops a running designer at once and leaves the job cancelled", async () => {
    const project = await db.project.findFirstOrThrow({ include: { steps: true } });
    const sound = await db.step.update({
      where: { projectId_kind: { projectId: project.id, kind: "sound" } },
      data: { state: "queued" },
    });
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId: sound.id, queue: "llm", kind: "step_run" } });
    await queue.add(
      "step_run",
      { kind: "step_run", step: "sound", stepId: sound.id, jobId, projectId: project.id, workspaceId: WORKSPACE, allowCli: true, note: "Work until cancelled" }, // prettier-ignore
      { jobId, attempts: 1 },
    );
    await expect.poll(() => calls.some((c) => c.prompt.includes("Work until cancelled")), { timeout: 60_000 }).toBe(true); // prettier-ignore
    const asked = Date.now();
    await db.job.update({ where: { id: jobId }, data: { state: "cancelled", finishedAt: new Date() } }); // prettier-ignore
    await expect.poll(() => stopped, { timeout: 10_000 }).toBe(true);
    expect(Date.now() - asked).toBeLessThan(5_000);
    await new Promise((r) => setTimeout(r, 500));
    expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).state).toBe("cancelled");
  }, 120_000);
});
