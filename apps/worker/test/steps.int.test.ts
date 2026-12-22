import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { AdapterOptions, LlmAdapter, LlmProviderId } from "@animatrix/ai";
import { createPrismaClient, type Database } from "@animatrix/db";
import {
  scriptContentSchema,
  styleFramesSchema,
  makeTimeline,
  timingDefaults,
  eventsChannel,
  initialStates,
  HOOK_TYPES,
  pitchesContentSchema,
  QUEUE_PREFIX,
  STEP_KINDS,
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
const pitch = (n: number) => ({
  title: `Pitch ${n}`,
  hook: "A hook.",
  journey: ["One", "Two", "Three"],
  surprises: ["A surprise"],
  reveal: "A reveal.",
  progress: "A dial",
  ending: "An ending.",
  why: "It holds.",
  factNotes: "None.",
});

/** A model that writes as many pitches as it's asked for, after `delayMs`. */
let delayMs = 0;
let lastPrompt = "";
let lastSystem = "";
const writer = (provider: LlmProviderId, _options: AdapterOptions = {}): LlmAdapter =>
  ({
    provider,
    generateText: (req: { webSearch: boolean }) => {
      expect(req.webSearch).toBe(true);
      return Promise.resolve({
        sourceUrls: [],
        text: "",
        model: provider,
        usage: { inputTokens: 20, outputTokens: 3 },
      });
    },
    generateStructured: async (req: {
      model: string;
      system?: string;
      messages: { content: string }[];
    }) => {
      lastPrompt = req.messages.map((m) => m.content).join("\n");
      lastSystem = req.system ?? "";
      const count = Number(/Write (\d+) distinct pitches/.exec(lastPrompt)?.[1] ?? 1);
      await new Promise((r) => setTimeout(r, delayMs));
      return {
        data: req.system?.startsWith("Art-direct")
          ? {
              direction: "Crisp solar diagrams",
              models: [
                {
                  name: "Star",
                  layers: Array.from({ length: 3 }, () => ({
                    d: "M10 10L100 20L90 80Z",
                    colour: "accent",
                    stroke: 0,
                  })),
                },
              ],
            }
          : req.system?.startsWith("Stage the supplied")
            ? {
                boards: Array.from(
                  { length: lastPrompt.includes("Zoom into the core") ? 1 : 8 },
                  () => ({
                    title: lastPrompt.includes("Zoom into the core") ? "Core" : "Star",
                    label: "",
                    motion: "push",
                    treatment: "neon",
                    objects: [{ model: 0, size: 60, angle: 0, x: 50, y: 50 }],
                  }),
                ),
              }
            : req.system?.startsWith("Write narration") ||
                req.system?.startsWith("Revise this script")
              ? {
                  promise: "Why stars shine",
                  lines: [
                    {
                      beat: 3,
                      act: "Act one",
                      text: "Stars shine.",
                      jobs: ["answer"],
                      facts: [1],
                      transition: false,
                      opens: "",
                      closes: "",
                    },
                  ],
                  ...(req.system.startsWith("Revise")
                    ? { notes: [{ line: 0, code: "TOO-SHORT", note: "A test script." }] }
                    : {}),
                }
              : req.system?.startsWith("Cut unnecessary")
                ? { text: "Light." }
                : req.system?.includes("genuinely different cold opens")
                  ? {
                      hooks: HOOK_TYPES.map((type) => ({
                        type,
                        promise: `${type} promise`,
                        lines: [
                          { text: type, visual: "Look", jobs: ["surprise"] },
                          {
                            text: "Why does it shine?",
                            visual: "Zoom, then the title card",
                            jobs: ["question"],
                          },
                        ],
                        why: "Strange.",
                        risk: "Plain.",
                      })),
                    }
                  : req.system?.includes("Design the whole video as beats")
                    ? {
                        visualLanguage: [{ element: "The Sun", rule: "Always gold" }],
                        coldOpen: [
                          {
                            question: "Already?",
                            change: "Zoom",
                            takeaway: "Hot",
                            onScreen: "",
                            hero: true,
                          },
                        ],
                        beats: [
                          {
                            act: "Act one",
                            question: "Why?",
                            visual: "Star",
                            change: "Zoom",
                            takeaway: "Hot",
                            jobs: ["answer"],
                            seconds: 40,
                            onScreen: "",
                            hero: false,
                          },
                        ],
                      }
                    : lastPrompt.includes("<material>")
                      ? {
                          facts: [
                            {
                              source: 1,
                              claim: "Heat",
                              quote: "The core is extremely hot",
                              value: "",
                              confidence: "high",
                            },
                          ],
                          idea: "Stars are slow fires.",
                          destination: "The core",
                          progress: "A depth gauge",
                          titles: ["Why Stars Shine"],
                          thumbnails: ["A glowing core; WHY SHINE?"],
                          acts: [
                            { title: "Start", summary: "Light", visuals: "Glow", seconds: 300 },
                            { title: "End", summary: "Heat", visuals: "Core", seconds: 340 },
                          ],
                        }
                      : { pitches: Array.from({ length: count }, (_, i) => pitch(i + 1)) },
        usage: { inputTokens: 300, outputTokens: 900 },
        model: req.model,
        repaired: false,
      };
    },
  }) as unknown as LlmAdapter;

describe("pipeline steps on the llm queue (M3a, F08)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let db: Database;
  let worker: RunningWorker;
  let queue: Queue<LlmJobData>;
  let events: QueueEvents;
  let connection: Redis;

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
    const provider = await db.providerCredential.create({
      data: { workspaceId: WORKSPACE, kind: "llm", provider: "ollama", label: "Ollama" },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: WORKSPACE,
        stage: "pitches",
        providerCredentialId: provider.id,
        model: "granite4.2:3b",
        fallbackOrder: 0,
      },
    });
    await db.stageModelSetting.create({
      data: {
        workspaceId: WORKSPACE,
        stage: "research",
        providerCredentialId: provider.id,
        model: "granite4.2:3b",
        fallbackOrder: 0,
      },
    });
    for (const stage of ["hooks", "beats", "script", "styleframes"] as const)
      await db.stageModelSetting.create({
        data: {
          workspaceId: WORKSPACE,
          stage,
          providerCredentialId: provider.id,
          model: stage === "styleframes" ? "art-model" : "granite4.2:3b",
          fallbackOrder: 0,
        },
      });
    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    worker = await startWorker({
      redisUrl,
      logger: pino({ level: "silent" }),
      version: "test",
      workerId: "w-steps",
      heartbeatIntervalMs: 1_000,
      llm: {
        db,
        keyring: null,
        localUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234" },
        createAdapter: writer,
      },
    });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue("llm", { connection, prefix: QUEUE_PREFIX });
    events = new QueueEvents("llm", { connection, prefix: QUEUE_PREFIX });
    await events.waitUntilReady();
  });

  afterAll(async () => {
    await events?.close();
    await queue?.close();
    await worker?.stop();
    await connection?.quit();
    await db?.$disconnect();
    await Promise.allSettled([pg?.stop(), redisContainer?.stop()]);
  });

  /** What POST …/steps/pitches/run leaves behind: a queued step and a job row. */
  async function queued(title: string, note?: string) {
    const states = initialStates();
    const project = await db.project.create({
      data: {
        workspaceId: WORKSPACE,
        title,
        slug: randomUUID(),
        brief: { topic: title, hook: "Start with the cold.", format: "explainer" },
        steps: {
          create: STEP_KINDS.map((kind) => ({
            kind,
            state: kind === "pitches" ? "queued" : states[kind],
          })),
        },
      },
      include: { steps: true },
    });
    const step = project.steps.find((s) => s.kind === "pitches")!;
    const jobId = randomUUID();
    await db.job.create({ data: { id: jobId, stepId: step.id, queue: "llm", kind: "step_run" } });
    const job = await queue.add(
      "step_run",
      {
        kind: "step_run",
        jobId,
        workspaceId: WORKSPACE,
        projectId: project.id,
        stepId: step.id,
        step: "pitches",
        count: 4,
        ...(note ? { note } : {}),
      },
      { jobId, attempts: 1 },
    );
    return { project, step, jobId, job };
  }

  it("F09-T07: a story is outlined from its pitch alone, in the channel's voice", async () => {
    await db.workspace.update({
      where: { id: WORKSPACE },
      data: { profile: { audience: "Seven-year-olds", houseRules: ["Nobody gets hurt."] } },
    });
    await db.lesson.create({
      data: { workspaceId: WORKSPACE, source: "user", text: "Keep names short.", appliesTo: ["research"] }, // prettier-ignore
    });
    try {
      const { project, step, job } = await queued("A lighthouse keeper afraid of the dark");
      await job.waitUntilFinished(events, 15000);
      await db.project.update({
        where: { id: project.id },
        data: { brief: { topic: "A lighthouse keeper afraid of the dark", hook: "", format: "short", genre: "story", tone: "calm" } }, // prettier-ignore
      });
      await db.step.update({ where: { id: step.id }, data: { state: "approved" } });
      await db.artefactVersion.updateMany({
        where: { artefact: { stepId: step.id } },
        data: { choice: 0 },
      });
      const target = await db.step.update({
        where: { projectId_kind: { projectId: project.id, kind: "research" } },
        data: { state: "queued" },
      });
      const jobId = randomUUID();
      await db.job.create({
        data: { id: jobId, stepId: target.id, queue: "llm", kind: "step_run" },
      });
      const run = await queue.add(
        "step_run",
        { kind: "step_run", step: "research", stepId: target.id, jobId, workspaceId: WORKSPACE, projectId: project.id }, // prettier-ignore
        { jobId, attempts: 1 },
      );
      await run.waitUntilFinished(events, 15000);
      expect(lastSystem).toContain("Research a short animated story");
      expect(lastSystem).toContain("Tone: calm.");
      expect(lastSystem).toContain("The audience: Seven-year-olds");
      expect(lastSystem).toContain("- Nobody gets hurt.\n- Keep names short.");
      const saved = await db.step.findUniqueOrThrow({
        where: { id: target.id },
        include: { artefacts: { include: { currentVersion: true } } },
      });
      expect(saved.state).toBe("awaiting_review");
      const content = saved.artefacts[0]?.currentVersion?.content as { warnings: string[] };
      expect(content).toMatchObject({
        facts: [{ claim: "Heat", quote: "", source: null, verifiedBy: "unverified" }],
      });
      expect(content.warnings.join(" ")).toContain("1 claim has no source");
    } finally {
      await db.lesson.deleteMany();
      await db.workspace.update({ where: { id: WORKSPACE }, data: { profile: {} } });
    }
  });

  it.each([null, "claudeCode", "codex"] as const)(
    "F09-T01: writes a timed outline from the selected pitch with account override %s",
    async (account) => {
      if (account)
        await db.providerCredential.create({
          data: { workspaceId: WORKSPACE, kind: "llm", provider: account, label: account },
        });
      const { project, step, job } = await queued("Solar fusion");
      await job.waitUntilFinished(events, 15000);
      await db.step.update({ where: { id: step.id }, data: { state: "approved" } });
      await db.artefactVersion.updateMany({
        where: { artefact: { stepId: step.id } },
        data: { choice: 1 },
      });
      const target = await db.step.update({
        where: { projectId_kind: { projectId: project.id, kind: "research" } },
        data: { state: "queued" },
      });
      const jobId = randomUUID();
      await db.job.create({
        data: { id: jobId, stepId: target.id, queue: "llm", kind: "step_run" },
      });
      const run = await queue.add(
        "step_run",
        {
          kind: "step_run",
          step: "research",
          stepId: target.id,
          jobId,
          workspaceId: WORKSPACE,
          projectId: project.id,
          ...(account ? { allowCli: true as const } : {}),
          research: {
            ...(account ? { autoProvider: account } : {}),
            search: Boolean(account),
            urls: [],
            pdfs: [{ name: "Sun.pdf", pages: ["", "The core is extremely hot."] }],
          },
        },
        { jobId, attempts: 1 },
      );
      await run.waitUntilFinished(events, 15000);
      expect(lastPrompt).toContain("Pitch 2");
      const records = await db.usageRecord.findMany({ where: { jobId } });
      expect(records.map((r) => r.provider)).toEqual(account ? [account, account] : ["ollama"]);
      const saved = await db.step.findUniqueOrThrow({
        where: { id: target.id },
        include: { artefacts: { include: { currentVersion: true } } },
      });
      expect(saved.state).toBe("awaiting_review");
      expect(saved.artefacts[0]?.currentVersion?.content).toMatchObject({
        facts: [{ verifiedBy: "ai", source: { name: "Sun.pdf", page: 2 } }],
        idea: "Stars are slow fires.",
        titles: ["Why Stars Shine"],
        acts: [{ seconds: 300, visuals: "Glow" }, { seconds: 340 }],
      });
      if (!account) {
        await db.step.update({ where: { id: target.id }, data: { state: "approved" } });
        for (const kind of ["hooks", "beats", "script", "styleframes"] as const) {
          const current = await db.step.update({
            where: { projectId_kind: { projectId: project.id, kind } },
            data: { state: "queued" },
          });
          const id = randomUUID();
          await db.job.create({ data: { id, stepId: current.id, queue: "llm", kind: "step_run" } });
          const next = await queue.add(
            "step_run",
            {
              kind: "step_run",
              step: kind,
              stepId: current.id,
              jobId: id,
              projectId: project.id,
              workspaceId: WORKSPACE,
            },
            { jobId: id, attempts: 1 },
          );
          await next.waitUntilFinished(events, 15000);
          const v = await db.artefactVersion.findFirstOrThrow({
            where: { artefact: { stepId: current.id } },
          });
          if (kind === "styleframes") {
            expect(v.modelUsed).toBe("art-model");
            const style = styleFramesSchema.parse(v.content);
            expect(style.look).toBe("mixed");
            expect(style.boards[0]?.treatment).toBe("neon");
            expect(style.boards).toHaveLength(8);
            expect(style.models[0]?.name).toBe("Star");
            style.boards[0]!.comment = "Zoom into the core";
            style.boards[0]!.review = "changes";
            style.boards[1]!.review = "approved";
            await db.artefactVersion.update({ where: { id: v.id }, data: { content: style } });
            const redo = randomUUID();
            await db.step.update({ where: { id: current.id }, data: { state: "queued" } });
            await db.job.create({
              data: { id: redo, stepId: current.id, queue: "llm", kind: "step_run" },
            });
            const revision = await queue.add(
              "step_run",
              {
                kind: "step_run",
                step: kind,
                stepId: current.id,
                projectId: project.id,
                workspaceId: WORKSPACE,
                jobId: redo,
                note: "Revise marked frames",
              },
              { jobId: redo },
            );
            await revision.waitUntilFinished(events, 15000);
            const saved = await db.artefactVersion.findFirstOrThrow({
              where: { artefactId: v.artefactId, n: 2 },
            });
            const revised = styleFramesSchema.parse(saved.content);
            expect(revised.boards[0]).toMatchObject({ title: "Core", review: "pending" });
            expect(revised.boards.slice(1)).toEqual(style.boards.slice(1));
            expect(revised.models).toEqual(style.models);
          } else if (kind === "hooks") {
            await db.artefactVersion.update({ where: { id: v.id }, data: { choice: 3 } });
            await db.step.update({ where: { id: current.id }, data: { state: "approved" } });
          } else if (kind === "beats") {
            // The chosen hook's lines open the sheet as written; the model's beats keep their
            // rough times (no rescaling to the outline).
            expect(v.content).toMatchObject({
              visualLanguage: [{ element: "The Sun" }],
              beats: [
                {
                  line: "visual demonstration",
                  act: "Cold open",
                  question: "Already?",
                  hero: true,
                },
                { line: "Why does it shine?", jobs: ["question"] },
                { act: "Act one", seconds: 40, jobs: ["answer"] },
              ],
            });
            await db.step.update({ where: { id: current.id }, data: { state: "approved" } });
          } else {
            // Job tags, acts and the promise, as the Playbook's script format has them; the
            // checker's findings went back to the writer, whose reasons are kept as notes.
            expect(v.content).toMatchObject({
              promise: "visual demonstration promise",
              lines: [
                {
                  text: "visual demonstration",
                  section: "Cold open",
                  job: "surprise",
                  surprise: true,
                },
                { text: "Why does it shine?", section: "Cold open", job: "question" },
                { text: "Stars shine.", facts: [1], section: "Act one", job: "answer" },
              ],
              notes: [{ code: "TOO-SHORT", lineId: "" }],
            });
            const jobId = randomUUID();
            await db.job.create({ data: { id: jobId, kind: "script_rewrite", queue: "llm" } });
            const rewrite = await queue.add(
              "script_rewrite",
              {
                kind: "script_rewrite",
                workspaceId: WORKSPACE,
                jobId,
                input: { action: "tighten", text: "Stars shine." },
              },
              { jobId, attempts: 1 },
            );
            await rewrite.waitUntilFinished(events, 15000);
            expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).result).toMatchObject(
              { text: "Light." },
            );
            expect(await db.artefactVersion.count({ where: { artefactId: v.artefactId } })).toBe(1);
            const script = scriptContentSchema.parse(v.content);
            const audio = {
              buildId: randomUUID(),
              duration: 6,
              lines: script.lines.map((l, i) => ({
                id: l.id,
                start: i * 2,
                duration: 2,
                words: [{ w: "shine", s: 0.2, e: 0.7 }],
                warnings: [],
              })),
            };
            const timing = await db.step.update({
              where: { projectId_kind: { projectId: project.id, kind: "timeline" } },
              data: { state: "approved" },
            });
            const art = await db.artefact.create({ data: { kind: "timeline", stepId: timing.id } });
            const map = await db.artefactVersion.create({
              data: {
                artefactId: art.id,
                createdBy: "user",
                n: 1,
                content: makeTimeline(audio, script, timingDefaults(audio)),
              },
            });
            await db.artefact.update({ where: { id: art.id }, data: { currentVersionId: map.id } });
          }
        }
      }
    },
  );
  it("writes the pitches as a new version and waits for the creator", async () => {
    await db.project.create({
      data: { workspaceId: WORKSPACE, title: "Light Never Ages", slug: "light", brief: {} },
    });
    const { step, jobId, job } = await queued("Absolute zero", "More about lasers");
    await job.waitUntilFinished(events, 15_000);
    const after = await db.step.findUniqueOrThrow({
      where: { id: step.id },
      include: { artefacts: { include: { currentVersion: true } } },
    });
    expect(after.state).toBe("awaiting_review");
    const version = after.artefacts[0]!.currentVersion!;
    expect(version).toMatchObject({
      n: 1,
      createdBy: "ai",
      modelUsed: "granite4.2:3b",
      promptVersion: "pitches@3",
      note: "More about lasers",
    });
    expect(pitchesContentSchema.parse(version.content).pitches).toHaveLength(4);
    // The brief, the note and earlier videos all reach the model.
    expect(lastPrompt).toMatch(/Absolute zero/);
    expect(lastPrompt).toMatch(/Start with the cold\./);
    expect(lastPrompt).toMatch(/More about lasers/);
    expect(lastPrompt).toMatch(/Light Never Ages/);
    const row = await db.job.findUniqueOrThrow({
      where: { id: jobId },
      include: { usageRecords: true },
    });
    expect(row.state).toBe("succeeded");
    expect(row.usageRecords).toHaveLength(1);
    // The browser hears about it.
    const stream = await connection.xrange(eventsChannel(WORKSPACE), "-", "+");
    const states = stream.map(([, fields]) => (JSON.parse(fields[1]!) as { state?: string }).state);
    expect(states).toEqual(expect.arrayContaining(["running", "awaiting_review"]));
  });

  it("drops the result when the creator cancels while the model writes", async () => {
    delayMs = 1_500;
    const { step, jobId, job } = await queued("The Moon");
    await expect
      .poll(async () => (await db.step.findUniqueOrThrow({ where: { id: step.id } })).state, {
        timeout: 5_000,
      })
      .toBe("running");
    // What POST …/cancel does.
    await db.$transaction([
      db.step.update({
        where: { id: step.id },
        data: { state: "ready", version: { increment: 1 } },
      }),
      db.job.update({ where: { id: jobId }, data: { state: "cancelled", finishedAt: new Date() } }),
    ]);
    await job.waitUntilFinished(events, 15_000).catch(() => undefined);
    const after = await db.step.findUniqueOrThrow({
      where: { id: step.id },
      include: { artefacts: true },
    });
    expect(after.state).toBe("ready");
    expect(after.artefacts).toEqual([]);
    expect((await db.job.findUniqueOrThrow({ where: { id: jobId } })).state).toBe("cancelled");
    delayMs = 0;
  });
});
