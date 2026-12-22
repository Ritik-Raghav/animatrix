import { kitFor, streamKit } from "./publish";
import { writeTiming } from "./timing";
import { saveRecording } from "./recording";
import { projectFolders, removeFolders } from "../files";
import { narrationJob, reviewAudio, source } from "./narration";
import type { LocalStorage } from "@animatrix/shared/storage";
import {
  narrationSchema,
  type NarrationJob,
  type NarrationRequest,
  type SpeechJob,
} from "@animatrix/shared";
import { createHash, randomUUID } from "node:crypto";
import type { Database, Prisma } from "@animatrix/db";
import {
  animationSchema,
  reviewOnly,
  soundSchema,
  renderSchema,
  renderReview,
  type RenderPreset,
  soundReviewOnly,
  soundAssetMetaSchema,
  styleFramesSchema,
  timelineSchema,
  validateFrames,
  approveStepBodySchema,
  rewriteInputSchema,
  spellInputSchema,
  pageQuerySchema,
  projectsQuerySchema,
  projectStatus,
  currentStep,
  CLI_PROVIDERS,
  createProjectBodySchema,
  initialStates,
  isPlanError,
  jobErrorSchema,
  orderTopicsBodySchema,
  pitchesContentSchema,
  plan,
  requestChangesBodySchema,
  runStepBodySchema,
  RUNNABLE_STEPS,
  saveTopicBodySchema,
  saveVersionBodySchema,
  STEP_CONTENT,
  STEP_KINDS,
  STEPS,
  stepActionBodySchema,
  updateProjectBodySchema,
  GENRES,
  hasMaterial,
  projectBriefSchema,
  hooksContentSchema,
  beatsContentSchema,
  opensWithHook,
  type ResearchInput,
  type ActivityView,
  type JobListItem,
  type StepAction,
  type StepKind,
  readStageChain,
  type AiStage,
  type StudioEvent,
  type TopicItem,
} from "@animatrix/shared";
import { checkApproval, properNouns, saveLanguage, settingsOf, spelling } from "./script";
import { extractPdf } from "./pdf";
import { raw, Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import type { EnqueueLlmJob } from "../ai/routes";
import { requireHost } from "../ai/host";
import { resolveWorkspace } from "../ai/workspace";
import type { EventBus } from "./events";
import {
  findProject,
  projectInclude,
  toProjectView,
  toVersionView,
  type ProjectRow,
} from "./views";

export interface ProjectRouteDeps {
  db: Database;
  mode: "full" | "demo";
  enqueue: EnqueueLlmJob;
  enqueueVoice?: (job: NarrationJob) => Promise<void>;
  /** Text to speech outside a project (the `tts` queue). */
  enqueueSpeech?: (job: SpeechJob) => Promise<void>;
  storage?: LocalStorage;
  events: EventBus;
  /** How often the SSE stream sends a keep-alive comment. */
  heartbeatMs?: number;
}

const uuid = z.uuid();
const LABEL = Object.fromEntries(STEPS.map((s) => [s.kind, s.label])) as Record<StepKind, string>;
/** The stage whose model runs each step (AI providers → Step models). */
const STEP_STAGE: Partial<Record<StepKind, AiStage>> = {
  pitches: "pitches",
  research: "research",
  hooks: "hooks",
  beats: "beats",
  script: "script",
  styleframes: "styleframes",
  scenes: "scenes",
  sound: "sound",
  publish: "publish",
};
/** The artefact each writing step produces. */
const ARTEFACT_OF: Partial<
  Record<
    StepKind,
    | "pitches"
    | "research"
    | "hooks"
    | "beats"
    | "script"
    | "styleframes"
    | "scenes"
    | "mix"
    | "publish_kit"
    | "render"
  >
> = {
  pitches: "pitches",
  research: "research",
  hooks: "hooks",
  beats: "beats",
  script: "script",
  styleframes: "styleframes",
  scenes: "scenes",
  sound: "mix",
  render: "render",
  publish: "publish_kit",
};

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

function stepKind(value: unknown): StepKind {
  const parsed = z.enum(STEP_KINDS).safeParse(value);
  if (!parsed.success) throw HttpError.notFound("No step with that name.");
  return parsed.data;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 60)
    .replace(/-+$/, "") || "video";

/** Fractional-ish ordering: positions are zero-padded integers with room between them. */
const position = (i: number) => String((i + 1) * 1024).padStart(12, "0");

function topicView(row: { id: string; title: string; pitch: unknown; createdAt: Date }): TopicItem {
  const hook = z.object({ hook: z.string() }).safeParse(row.pitch);
  return {
    id: row.id,
    title: row.title,
    hook: hook.success ? hook.data.hook : "",
    createdAt: row.createdAt.toISOString(),
  };
}

const CONFLICT = "This step changed somewhere else. Reload to see the latest, then try again.";

/**
 * Projects, their steps and versions, the topic queue, the Home overview, jobs and live
 * events (F06, F07, F08, F23; ARCHITECTURE.md sections 6 and 9).
 */
export function projectsRouter(deps: ProjectRouteDeps): Router {
  const router = Router();
  const { db, events } = deps;
  if (deps.mode === "demo") return router;

  const publish = (workspaceId: string, event: StudioEvent) =>
    events.publish(workspaceId, event).catch(() => undefined);

  async function project(workspaceId: string, id: unknown): Promise<ProjectRow> {
    const parsed = uuid.safeParse(id);
    const row = parsed.success ? await findProject(db, workspaceId, parsed.data) : null;
    if (!row) throw HttpError.notFound("No project with that id.");
    return row;
  }

  /**
   * Applies a state-machine action to a project inside one transaction. The step's version
   * must match what the caller saw, so two approvals can't both win (F07-T07).
   */
  function checkFrames(row: ProjectRow, content: unknown) {
    const step = row.steps.find((s) => s.kind === "timeline");
    const version = step?.artefacts[0]?.currentVersion;
    if (!version || step?.state !== "approved") throw HttpError.conflict("Save timing first.");
    const frames = styleFramesSchema.parse(content);
    if (!validateFrames(frames, timelineSchema.parse(version.content), version.id))
      throw HttpError.conflict("The timing changed. Generate frames from the new timing.");
    return frames;
  }
  async function act(
    tx: Prisma.TransactionClient,
    row: ProjectRow,
    kind: StepKind,
    action: StepAction,
    expected: number | null,
  ) {
    const snapshot = row.steps.map((s) => ({
      kind: s.kind,
      state: s.state,
      hasDraft: Boolean(s.artefacts[0]?.currentVersionId),
    }));
    const target = row.steps.find((s) => s.kind === kind)!;
    if (expected !== null && target.version !== expected) throw HttpError.conflict(CONFLICT);
    const result = plan(snapshot, kind, action);
    if (isPlanError(result)) throw HttpError.conflict(result.message);
    for (const change of result.changes) {
      const step = row.steps.find((s) => s.kind === change.kind)!;
      const updated = await tx.step.updateMany({
        where: { id: step.id, version: step.version, state: change.from },
        data: {
          state: change.to,
          version: { increment: 1 },
          lockedAt: change.to === "locked" ? new Date() : null,
          staleReason: change.to === "stale" ? `${LABEL[kind]} changed after this was made.` : null,
        },
      });
      if (!updated.count) throw HttpError.conflict(CONFLICT);
    }
    await tx.project.update({ where: { id: row.id }, data: { updatedAt: new Date() } });
    return result.changes;
  }

  async function reply(workspaceId: string, id: string) {
    return toProjectView((await findProject(db, workspaceId, id))!);
  }

  // ─── Home overview ────────────────────────────────────────────────────────

  router.get("/workspaces/:workspaceId/studio", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const [projects, queue, approved] = await Promise.all([
      db.project.findMany({
        where: { workspaceId, deletedAt: null, status: "active" },
        include: projectInclude,
        orderBy: { updatedAt: "desc" },
      }),
      db.topicQueueItem.findMany({
        where: { workspaceId, projectId: null },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      }),
      db.artefactVersion.findMany({
        where: {
          approvedAt: { not: null },
          artefact: { step: { project: { workspaceId, deletedAt: null } } },
        },
        orderBy: { approvedAt: "desc" },
        take: 20,
        include: { artefact: { include: { step: { include: { project: true } } } } },
      }),
    ]);
    const activity: ActivityView[] = approved.map((v) => {
      const step = v.artefact.step;
      const locked = step.state === "locked";
      const content = pitchesContentSchema.safeParse(v.content);
      const picked = step.kind === "pitches" && content.success && v.choice !== null;
      return {
        id: v.id,
        at: v.approvedAt!.toISOString(),
        projectId: step.project.id,
        projectTitle: step.project.title,
        stepId: step.id,
        step: step.kind,
        kind: locked ? "locked" : "approved",
        text: picked
          ? `Pitch chosen: ${content.data.pitches[v.choice!]?.title ?? "untitled"}`
          : `${LABEL[step.kind]} ${locked ? "locked" : "approved"}`,
      };
    });
    res.set("Cache-Control", "no-store").json({
      projects: projects.map(toProjectView),
      queue: queue.map(topicView),
      activity,
    });
  });

  // ─── Projects ────────────────────────────────────────────────────────────

  // The Projects page, a page at a time: filters and order run here on a light list (titles,
  // dates and step states), and only the page's projects load in full.
  router.get("/workspaces/:workspaceId/projects", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const query = projectsQuerySchema.parse(req.query);
    const light = await db.project.findMany({
      where: { workspaceId, deletedAt: null, status: "active" },
      select: { id: true, title: true, updatedAt: true, steps: { select: { kind: true, state: true } } }, // prettier-ignore
    });
    const rows = light.map((p) => ({
      ...p,
      day: p.updatedAt.toISOString().slice(0, 10),
      step: currentStep(p.steps),
      status: projectStatus(p.steps),
    }));
    const q = query.q.toLowerCase();
    const matching = rows
      .filter(
        (p) =>
          (!q || p.title.toLowerCase().includes(q)) &&
          (!query.status || p.status === query.status) &&
          (!query.step || p.step === query.step) &&
          (!query.month || p.day.startsWith(query.month)),
      )
      .sort((a, b) => {
        const byDate = b.day.localeCompare(a.day);
        const title = a.title.localeCompare(b.title);
        if (query.sort === "title") return title || a.id.localeCompare(b.id);
        return (query.sort === "oldest" ? -byDate : byDate) || title || a.id.localeCompare(b.id);
      });
    const ids = matching
      .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
      .map((p) => p.id);
    const full = await db.project.findMany({ where: { id: { in: ids } }, include: projectInclude });
    const byId = new Map(full.map((p) => [p.id, p]));
    res.set("Cache-Control", "no-store").json({
      projects: ids.flatMap((id) => (byId.has(id) ? [toProjectView(byId.get(id)!)] : [])),
      total: matching.length,
      all: rows.length,
      months: [...new Set(rows.map((p) => p.day.slice(0, 7)))].sort().reverse(),
      steps: STEP_KINDS.filter((k) => rows.some((p) => p.step === k)),
    });
  });

  router.post("/workspaces/:workspaceId/projects", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = createProjectBodySchema.parse(req.body);
    const { topic, format, genre, tone, length } = body;
    const brief = { topic, hook: body.pitch?.hook ?? body.hook, format, genre, tone, length };
    const title = (body.pitch?.title ?? body.topic).slice(0, 120);
    const id = await db.$transaction(async (tx) => {
      if (body.topicItemId) {
        const item = await tx.topicQueueItem.findFirst({
          where: { id: body.topicItemId, workspaceId },
        });
        if (!item) throw HttpError.notFound("That topic isn't in the queue any more.");
        if (item.projectId) throw HttpError.conflict("That topic already has a project.");
      }
      const taken = new Set(
        (
          await tx.project.findMany({
            where: { workspaceId, slug: { startsWith: slugify(title) } },
            select: { slug: true },
          })
        ).map((p) => p.slug),
      );
      let slug = slugify(title);
      for (let n = 2; taken.has(slug); n++) slug = `${slugify(title)}-${n}`;
      const states = initialStates();
      if (body.pitch) {
        states.pitches = "approved";
        states.research = "ready";
      }
      const created = await tx.project.create({
        data: {
          workspaceId,
          title,
          slug,
          brief,
          steps: { create: STEP_KINDS.map((kind) => ({ kind, state: states[kind] })) },
        },
        include: { steps: true },
      });
      if (body.pitch) {
        // Started from a pitch already chosen on Home: step 0 is that pitch, approved.
        const step = created.steps.find((s) => s.kind === "pitches")!;
        const artefact = await tx.artefact.create({ data: { stepId: step.id, kind: "pitches" } });
        const version = await tx.artefactVersion.create({
          data: {
            artefactId: artefact.id,
            n: 1,
            content: { pitches: [body.pitch] },
            createdBy: "user",
            choice: 0,
            approvedAt: new Date(),
            note: "Chosen on Home",
          },
        });
        await tx.artefact.update({
          where: { id: artefact.id },
          data: { currentVersionId: version.id },
        });
      }
      if (body.topicItemId)
        await tx.topicQueueItem.update({
          where: { id: body.topicItemId },
          data: { projectId: created.id },
        });
      return created.id;
    });
    void publish(workspaceId, { type: "project", projectId: id });
    if (body.topicItemId) void publish(workspaceId, { type: "queue" });
    res.status(201).json(await reply(workspaceId, id));
  });

  router.get("/workspaces/:workspaceId/projects/:projectId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    res
      .set("Cache-Control", "no-store")
      .json(toProjectView(await project(workspaceId, req.params.projectId)));
  });

  router.patch("/workspaces/:workspaceId/projects/:projectId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const { direction, ...body } = updateProjectBodySchema.parse(req.body);
    const brief = projectBriefSchema.safeParse(row.brief).data;
    await db.project.update({
      where: { id: row.id },
      data: {
        ...body,
        ...(direction && brief ? { brief: { ...brief, ...direction } } : {}),
      },
    });
    void publish(workspaceId, { type: "project", projectId: row.id });
    res.json(await reply(workspaceId, row.id));
  });

  router.delete("/workspaces/:workspaceId/projects/:projectId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    if (row.steps.some((s) => s.state === "queued" || s.state === "running"))
      throw HttpError.conflict("A step is still running. Cancel it first.");
    // Permanent: the topic goes back to the queue, steps and versions cascade, jobs stay in the
    // history without a project, and every file the project made is removed from disk.
    await db.$transaction([
      db.topicQueueItem.updateMany({ where: { projectId: row.id }, data: { projectId: null } }),
      db.project.delete({ where: { id: row.id } }),
    ]);
    const freedBytes = await removeFolders(deps.storage, projectFolders(row.id), req.log);
    void publish(workspaceId, { type: "project", projectId: row.id });
    void publish(workspaceId, { type: "queue" });
    res.json({ freedBytes });
  });

  // ─── Steps ───────────────────────────────────────────────────────────────

  router.post(
    "/workspaces/:workspaceId/projects/:projectId/research/pdf",
    raw({ type: ["application/pdf", "application/octet-stream"], limit: "2mb" }),
    async (req, res) => {
      await project(workspaceOf(req), req.params.projectId);
      res.set("Cache-Control", "no-store").json(await extractPdf(req.body));
    },
  );
  const scriptTools = "/workspaces/:workspaceId/script";
  router.get(scriptTools + "/settings", async (req, res) => {
    res.json(await settingsOf(db, workspaceOf(req)));
  });
  router.put(scriptTools + "/settings", async (req, res) => {
    res.json(await saveLanguage(db, workspaceOf(req), req.body));
  });
  router.post(scriptTools + "/spelling", async (req, res) => {
    const { texts } = spellInputSchema.parse(req.body);
    const settings = await settingsOf(db, workspaceOf(req));
    res.json({
      words: await spelling(texts, settings),
      properNouns: await properNouns(texts, settings),
    });
  });
  router.post("/workspaces/:workspaceId/projects/:projectId/script/rewrite", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const step = row.steps.find((s) => s.kind === "script")!;
    if (
      !["approved", "awaiting_review", "failed", "stale"].includes(step.state) ||
      !step.artefacts[0]?.currentVersion
    )
      throw HttpError.conflict("Open an editable script first.");
    const input = rewriteInputSchema.parse(req.body);
    const links = await db.stageModelSetting.findMany({
      where: { workspaceId, stage: "script" },
      select: { providerCredential: { select: { provider: true } } },
    });
    if (!links.length) throw HttpError.conflict("Choose a model for Script first.");
    const cli = links.some((l) => CLI_PROVIDERS.some((p) => p === l.providerCredential.provider));
    if (cli) requireHost(req);
    const jobId = randomUUID();
    await db.job.create({
      data: { id: jobId, kind: "script_rewrite", queue: "llm", requestId: req.requestId },
    });
    try {
      await deps.enqueue({
        kind: "script_rewrite",
        workspaceId,
        jobId,
        input,
        ...(cli ? { allowCli: true as const } : {}),
      });
    } catch {
      const error = { code: "queue", message: "The writing queue is unavailable." };
      await db.job.update({
        where: { id: jobId },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      throw HttpError.unavailable(error.message);
    }
    res.status(202).json({ jobId });
  });
  const stepPath = "/workspaces/:workspaceId/projects/:projectId/steps/:kind";

  async function startRun(
    req: Request,
    workspaceId: string,
    row: ProjectRow,
    kind: StepKind,
    action: "run" | "requestChanges",
    body: {
      version: number;
      note?: string | undefined;
      count?: number | undefined;
      preset?: RenderPreset | undefined;
      narration?: NarrationRequest | undefined;
      research?: ResearchInput | undefined;
    },
  ) {
    if (!RUNNABLE_STEPS.includes(kind))
      throw HttpError.conflict(`${LABEL[kind]} isn't available yet. It arrives in a later update.`);
    const idempotencyKey = req.get("idempotency-key")?.slice(0, 200);
    if (idempotencyKey) {
      const existing = await db.job.findUnique({ where: { idempotencyKey } });
      if (existing) return existing.id;
    }
    const auto = kind === "research" ? body.research?.autoProvider : undefined;
    let cli = Boolean(auto);
    const jobId = randomUUID();
    const audio =
      kind === "voice"
        ? await narrationJob(db, row, body.narration ?? { mode: "generate", takes: 5 }, jobId)
        : null;
    if (kind === "publish" && row.steps.find((s) => s.kind === "render")?.state !== "approved")
      throw HttpError.conflict("Approve the master first.");
    if (audio) {
      if (audio.request.mode === "recording") {
        const base = "voice/" + row.id + "/recordings/" + source(row).id + "/";
        for (const id of audio.request.recordingIds)
          if (!(await deps.storage?.exists(base + id)))
            throw HttpError.validation([], "Upload the recording for this script first.");
      }
      if (!deps.enqueueVoice) throw HttpError.unavailable("The voice queue is unavailable.");
    } else if (kind === "render") {
      if (action !== "run")
        throw HttpError.conflict("Revise the animation or sound before rendering again.");
      const input = row.steps.find((s) => s.kind === "sound");
      const sound = soundSchema.safeParse(input?.artefacts[0]?.currentVersion?.content).data;
      if (input?.state !== "approved" || !sound?.mix || sound.stage !== "mix")
        throw HttpError.conflict("Approve the final mix before rendering.");
      if (!(await deps.storage?.exists(sound.mix.wav)))
        throw HttpError.conflict("The approved WAV is missing. Rebuild the mix first.");
    } else if (auto) {
      requireHost(req);
      const connected = await db.providerCredential.findFirst({
        where: { workspaceId, provider: auto, kind: "llm" },
        select: { id: true },
      });
      if (!connected)
        throw HttpError.conflict(
          `Connect ${auto === "claudeCode" ? "Claude Code" : "Codex"} on AI providers first.`,
        );
    } else {
      const stage = STEP_STAGE[kind]!;
      const chain = await readStageChain(stage, (key) =>
        db.stageModelSetting.findMany({
          where: { workspaceId, stage: key },
          orderBy: { fallbackOrder: "asc" },
          select: { providerCredential: { select: { provider: true } } },
        }),
      );
      if (!chain.length)
        throw HttpError.conflict(`Choose a model for ${LABEL[stage]} on AI providers first.`);
      if (kind === "research") {
        // A factual genre needs something to read; a story, how-to or product video can start from
        // the pitch alone.
        const { genre } = projectBriefSchema.parse(row.brief);
        if (GENRES[genre].research === "sourced" && !(body.research && hasMaterial(body.research)))
          throw HttpError.validation([], "Add a link, a PDF or your notes, or turn on search.");
        if (body.research?.search && chain[0]?.providerCredential.provider !== "gemini")
          throw HttpError.conflict(
            "Web search needs a Gemini API model first in Research. Or turn search off and supply links or PDFs.",
          );
      }
      cli = chain.some((c) => CLI_PROVIDERS.some((p) => p === c.providerCredential.provider));
      // Animation and Sound are written by a coding agent, as video-studio's were.
      if (
        (kind === "scenes" || kind === "sound") &&
        !chain.some((c) => ["claudeCode", "codex"].includes(c.providerCredential.provider))
      )
        throw HttpError.conflict(
          `${LABEL[kind]} needs Claude Code or Codex in Step models: the model works in the project's files.`,
        );
      if (cli) requireHost(req);
    }
    const step = row.steps.find((s) => s.kind === kind)!;
    await db.$transaction(async (tx) => {
      await act(tx, row, kind, action, body.version);
      await tx.job.create({
        data: {
          id: jobId,
          stepId: step.id,
          queue: audio ? "tts" : kind === "render" ? "render" : "llm",
          kind: audio ? "narration" : "step_run",
          requestId: req.requestId,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      });
    });
    try {
      if (audio) await deps.enqueueVoice!(audio);
      else
        await deps.enqueue({
          kind: "step_run",
          jobId,
          workspaceId,
          projectId: row.id,
          stepId: step.id,
          step: kind,
          ...(kind === "render" ? { preset: body.preset ?? "4k60" } : {}),
          ...(body.note ? { note: body.note } : {}),
          ...(kind === "research" && body.research ? { research: body.research } : {}),
          ...(body.count ? { count: body.count } : {}),
          ...(cli ? { allowCli: true as const } : {}),
        });
    } catch {
      const error = { code: "queue", message: "The job queue isn't reachable." };
      await db.$transaction([
        db.job.update({
          where: { id: jobId },
          data: { state: "failed", finishedAt: new Date(), error },
        }),
        db.step.update({
          where: { id: step.id },
          data: { state: "failed", version: { increment: 1 } },
        }),
      ]);
      void publish(workspaceId, { type: "step", projectId: row.id, step: kind, state: "failed" });
      throw HttpError.unavailable(
        "The job queue isn't reachable, so the step can't start. Check that Redis is running.",
      );
    }
    void publish(workspaceId, {
      type: "job",
      projectId: row.id,
      jobId,
      step: kind,
      state: "queued",
    });
    return jobId;
  }

  router.post("/workspaces/:workspaceId/projects/:projectId/voice/recordings", async (req, res) => {
    const row = await project(workspaceOf(req), req.params.projectId);
    const script = source(row);
    if (!deps.storage) throw HttpError.unavailable("Recording storage is unavailable.");
    const recordingId = randomUUID();
    await saveRecording(
      req,
      deps.storage,
      "voice/" + row.id + "/recordings/" + script.id + "/" + recordingId,
    );
    res.status(201).json({ recordingId });
  });
  router.get("/workspaces/:workspaceId/projects/:projectId/voice/audio/:file", async (req, res) => {
    const row = await project(workspaceOf(req), req.params.projectId);
    const audio = narrationSchema.safeParse(
      row.steps.find((s) => s.kind === "voice")?.artefacts[0]?.currentVersion?.content,
    ).data;
    const name = req.params.file;
    if (!audio || !deps.storage) throw HttpError.notFound("No narration yet.");
    const key =
      name === "narration.wav" || name === "narration.mp3"
        ? audio.buildId + "/" + name
        : audio.tracks.some((t) => t.takes.some((x) => x.id + ".wav" === name))
          ? "takes/" + name
          : null;
    if (!key) throw HttpError.notFound("No such take.");
    const file = "voice/" + row.id + "/" + key;
    if (!(await deps.storage.exists(file))) throw HttpError.notFound("The audio file is missing.");
    res
      .set("Cache-Control", "private, no-store")
      .sendFile(deps.storage.path(file), { dotfiles: "allow" });
  });
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/animation/preview/:batch",
    async (req, res) => {
      const row = await project(workspaceOf(req), req.params.projectId);
      const animation = animationSchema.safeParse(
        row.steps.find((s) => s.kind === "scenes")?.artefacts[0]?.currentVersion?.content,
      ).data;
      const index = Number(req.params.batch) - 1;
      const key = animation?.batches[index]?.preview;
      if (!key || !deps.storage) throw HttpError.notFound("No preview for that batch yet.");
      if (!(await deps.storage.exists(key)))
        throw HttpError.notFound("The preview file is missing.");
      res
        .set("Cache-Control", "private, no-store")
        .type("video/mp4")
        .sendFile(deps.storage.path(key), { dotfiles: "allow" });
    },
  );
  // ─── Sound (F17) ─────────────────────────────────────────────────────────

  /** The creator downloaded a pick from its page and adds it: it joins the library with its licence. */
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/sound/picks/:pickId/file",
    async (req, res) => {
      const workspaceId = workspaceOf(req);
      const row = await project(workspaceId, req.params.projectId);
      const step = row.steps.find((s) => s.kind === "sound")!;
      const sound = soundSchema.safeParse(step.artefacts[0]?.currentVersion?.content).data;
      const pick = sound?.picks.find((p) => p.id === req.params.pickId);
      if (!sound || !pick) throw HttpError.notFound("No such new sound.");
      if (pick.state === "added") throw HttpError.conflict("This sound is already added.");
      if (req.query.checked !== "1")
        throw HttpError.validation(
          [],
          "Confirm the page isn't Content ID registered or AI-generated before adding it.",
        );
      if (!deps.storage) throw HttpError.unavailable("Sound storage is unavailable.");
      const upload = `library/sound/upload-${randomUUID()}`;
      const found = await saveRecording(req, deps.storage, upload, {
        limit: 200_000_000,
        artwork: true,
        what: "sound",
      });
      const bytes = await deps.storage.get(upload);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const existing = await db.asset.findFirst({ where: { workspaceId, sha256, kind: "audio" } });
      let assetId = existing?.id;
      if (!assetId) {
        const key = `library/sound/${sha256.slice(0, 20)}.${found.format_name}`;
        await deps.storage.put(key, bytes);
        const taken = new Set(
          (await db.asset.findMany({ where: { workspaceId, kind: "audio" }, select: { meta: true } })) // prettier-ignore
            .map((a) => soundAssetMetaSchema.safeParse(a.meta).data?.name),
        );
        const stem =
          (pick.title || pick.need).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sound"; // prettier-ignore
        let name = stem,
          n = 2;
        while (taken.has(name)) name = `${stem}-${n++}`;
        const asset = await db.asset.create({
          data: {
            workspaceId,
            kind: "audio",
            storageKey: key,
            fileName: `${name}.${found.format_name}`,
            mime: found.format_name === "mp3" ? "audio/mpeg" : `audio/${found.format_name}`,
            bytes: BigInt(bytes.length),
            sha256,
            licence: { title: pick.title || pick.need, creator: pick.creator, page: pick.page, licence: pick.licence, attribution: "" }, // prettier-ignore
            meta: {
              role: pick.kind,
              name,
              duration: Math.round(found.duration * 100) / 100,
              measure: {},
              vocals: null,
              origin: pick.page,
            },
          },
        });
        assetId = asset.id;
      }
      await deps.storage.delete(upload).catch(() => undefined);
      const content = {
        ...sound,
        picks: sound.picks.map((p) => (p.id === pick.id ? { ...p, state: "added" as const, assetId } : p)), // prettier-ignore
      };
      await saveVersion(workspaceId, row, "sound", step.version, content, "Added a new sound", null, true); // prettier-ignore
      res.status(201).json(await reply(workspaceId, row.id));
    },
  );
  router.get("/workspaces/:workspaceId/projects/:projectId/sound/media/:file", async (req, res) => {
    const row = await project(workspaceOf(req), req.params.projectId);
    const sound = soundSchema.safeParse(
      row.steps.find((s) => s.kind === "sound")?.artefacts[0]?.currentVersion?.content,
    ).data;
    const file = req.params.file;
    const key = file === "preview.mp4" ? sound?.mix?.preview : file === "mix.wav" ? sound?.mix?.wav : null; // prettier-ignore
    if (!key || !deps.storage) throw HttpError.notFound("No mix yet.");
    if (!(await deps.storage.exists(key))) throw HttpError.notFound("The mix file is missing.");
    res
      .set("Cache-Control", "private, no-store")
      .type(file === "preview.mp4" ? "video/mp4" : "audio/wav")
      .sendFile(deps.storage.path(key), { dotfiles: "allow" });
  });
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/render/media/:file",
    async (req, res) => {
      const row = await project(workspaceOf(req), req.params.projectId);
      const report = renderSchema.safeParse(
        row.steps.find((s) => s.kind === "render")?.artefacts[0]?.currentVersion?.content,
      ).data;
      const file = req.params.file;
      if (!report || !deps.storage || (file !== "master.mp4" && file !== "proxy.mp4"))
        throw HttpError.notFound("No such render.");
      const key = `render/${row.id}/${report.jobId}/${file}`;
      if (!(await deps.storage.exists(key))) throw HttpError.notFound("Render file missing.");
      if (req.query.download === "1") res.attachment(`animatrix-${report.preset}-${file}`);
      res
        .set("Cache-Control", "private, no-store")
        .type("video/mp4")
        .sendFile(deps.storage.path(key), { dotfiles: "allow" });
    },
  );
  router.get("/workspaces/:workspaceId/projects/:projectId/publish/:file", async (req, res) => {
    const row = await project(workspaceOf(req), req.params.projectId);
    const step = row.steps.find((s) => s.kind === "publish");
    const version = step?.artefacts[0]?.currentVersion;
    if (!version || req.query.v !== version.id)
      throw HttpError.conflict("Refresh the kit to download the latest version.");
    const { kit, report, files, problem } = kitFor(row, version.content);
    const file = req.params.file;
    res.setHeader("Cache-Control", "private, no-store");
    if (/^cover-[0-2]\.jpg$/.test(file)) {
      res.type("image/jpeg");
      return streamKit(res, {
        cover: { ...kit.thumbnails[Number(file[6])], backdrop: kit.backdrop },
      });
    }
    if (file === "captions.en.srt" || file === "captions.en.vtt")
      return res.attachment(file).send(Buffer.from(files[file]));
    if (file !== "kit.zip") throw HttpError.notFound("Unknown kit file.");
    if (step?.state !== "approved" || problem)
      throw HttpError.conflict("Approve the kit before exporting.");
    const key = "render/" + row.id + "/" + report.jobId + "/master.mp4";
    if (!deps.storage || !(await deps.storage.exists(key)))
      throw HttpError.conflict("The master is missing. Render again.");
    res.attachment("publishing-kit.zip");
    return streamKit(res, {
      files,
      covers: kit.thumbnails.map((t) => ({ ...t, backdrop: kit.backdrop })),
      index: kit.thumbnailIndex,
      master: deps.storage.path(key),
    });
  });
  router.post(`${stepPath}/run`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const jobId = await startRun(
      req,
      workspaceId,
      row,
      kind,
      "run",
      runStepBodySchema.parse(req.body),
    );
    res.status(202).json({ jobId, project: await reply(workspaceId, row.id) });
  });

  router.post(`${stepPath}/request-changes`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const body = requestChangesBodySchema.parse(req.body);
    const jobId = await startRun(req, workspaceId, row, kind, "requestChanges", body);
    res.status(202).json({ jobId, project: await reply(workspaceId, row.id) });
  });

  router.post(`${stepPath}/approve`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const body = approveStepBodySchema.parse(req.body);
    const step = row.steps.find((s) => s.kind === kind)!;
    const current = step.artefacts[0]?.currentVersion;
    if (
      kind === "styleframes" &&
      checkFrames(row, current?.content).boards.some((b) => b.review === "changes")
    )
      throw HttpError.conflict("Resolve requested frame changes before approving the look.");
    if (
      kind === "scenes" &&
      animationSchema.parse(current?.content).batches.some((b) => b.review !== "approved")
    )
      throw HttpError.conflict("Approve every batch before approving the animation.");
    if (kind === "sound") {
      const sound = soundSchema.parse(current?.content);
      if (sound.picks.some((p) => p.state === "proposed"))
        throw HttpError.conflict("Add or skip each new sound, then mix again before approving.");
      if (sound.stage !== "mix" || !sound.mix)
        throw HttpError.conflict("Mix with the sounds you added before approving.");
    }
    let reviewedRender: ReturnType<typeof renderReview> | undefined;
    if (kind === "render") {
      const report = renderSchema.parse(current?.content);
      if (
        report.soundId !==
          row.steps.find((s) => s.kind === "sound")?.artefacts[0]?.currentVersion?.id ||
        report.animationId !==
          row.steps.find((s) => s.kind === "scenes")?.artefacts[0]?.currentVersion?.id
      )
        throw HttpError.conflict("Inputs changed. Render again.");
      if (!(await deps.storage?.exists(`render/${row.id}/${report.jobId}/master.mp4`)))
        throw HttpError.conflict("The master is missing. Render again.");
      reviewedRender = renderReview(report, body.reasons?.override);
      if (!reviewedRender)
        throw HttpError.conflict("Resolve the failed checks or give a reason to continue.");
    }
    const reviewed =
      kind === "voice"
        ? reviewAudio(row, body.reasons ?? {})
        : kind === "script" && current
          ? await checkApproval(db, workspaceId, row, current.content, body.reasons ?? {})
          : null;
    if (kind === "publish") {
      const { kit, problem } = kitFor(row, current?.content);
      if (problem || body.choice !== kit.titleIndex)
        throw HttpError.conflict(problem ?? "Save the selected title before approving.");
    }
    const pick = kind !== "publish" && STEPS.find((s) => s.kind === kind)!.checkpoint === "pick";
    let title: string | undefined;
    if (pick && current) {
      const options = pitchesContentSchema.safeParse(current.content);
      const count =
        kind === "hooks"
          ? hooksContentSchema.parse(current.content).hooks.length
          : options.success
            ? options.data.pitches.length
            : 0;
      if (body.choice === undefined || body.choice >= count)
        throw HttpError.validation([{ path: "choice", message: "Pick one of the options." }]);
      if (kind === "pitches" && options.success) title = options.data.pitches[body.choice]?.title;
    }
    await db.$transaction(async (tx) => {
      await act(tx, row, kind, "approve", body.version);
      if (current)
        await tx.artefactVersion.update({
          where: { id: current.id },
          data: {
            ...(reviewed ? { content: reviewed } : {}),
            ...(reviewedRender ? { content: reviewedRender } : {}),
            approvedAt: new Date(),
            choice: pick ? (body.choice ?? null) : null,
          },
        });
      if (kind === "voice") await writeTiming(tx, row);
      // Picking a pitch names the video.
      if (title)
        await tx.project.update({ where: { id: row.id }, data: { title: title.slice(0, 120) } });
    });
    void publish(workspaceId, {
      type: "step",
      projectId: row.id,
      step: kind,
      state: reviewed ? "locked" : "approved",
    });
    res.json(await reply(workspaceId, row.id));
  });

  for (const [path, action] of [
    ["reopen", "reopen"],
    ["unlock", "unlock"],
  ] as const) {
    router.post(`${stepPath}/${path}`, async (req, res) => {
      const workspaceId = workspaceOf(req);
      const row = await project(workspaceId, req.params.projectId);
      const kind = stepKind(req.params.kind);
      const body = stepActionBodySchema.parse(req.body);
      const current = row.steps.find((s) => s.kind === kind)!.artefacts[0]?.currentVersion;
      await db.$transaction(async (tx) => {
        await act(tx, row, kind, action, body.version);
        if (action === "reopen" && current)
          await tx.artefactVersion.update({
            where: { id: current.id },
            data: { approvedAt: null, choice: null },
          });
      });
      void publish(workspaceId, { type: "step", projectId: row.id, step: kind });
      res.json(await reply(workspaceId, row.id));
    });
  }

  router.post(`${stepPath}/cancel`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const body = stepActionBodySchema.parse(req.body);
    const step = row.steps.find((s) => s.kind === kind)!;
    await db.$transaction(async (tx) => {
      await act(tx, row, kind, "cancel", body.version);
      // The worker checks this before it saves, and drops the result.
      await tx.job.updateMany({
        where: { stepId: step.id, state: { in: ["queued", "running"] } },
        data: { state: "cancelled", finishedAt: new Date() },
      });
    });
    void publish(workspaceId, { type: "step", projectId: row.id, step: kind, state: "cancelled" });
    res.json(await reply(workspaceId, row.id));
  });

  // ─── Versions (F07) ──────────────────────────────────────────────────────

  router.get(`${stepPath}/versions`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const step = row.steps.find((s) => s.kind === stepKind(req.params.kind))!;
    const versions = await db.artefactVersion.findMany({
      where: { artefact: { stepId: step.id } },
      orderBy: { n: "desc" },
    });
    res.set("Cache-Control", "no-store").json({ versions: versions.map(toVersionView) });
  });

  async function saveVersion(
    workspaceId: string,
    row: ProjectRow,
    kind: StepKind,
    expected: number,
    content: unknown,
    note: string | null,
    parentId: string | null,
    trusted = false,
  ) {
    if (kind === "timeline") {
      await db.$transaction(async (tx) => {
        await act(tx, row, kind, "edit", expected);
        await writeTiming(tx, row, { content, note, parentId });
      });
      void publish(workspaceId, { type: "step", projectId: row.id, step: kind, state: "approved" });
      return;
    }
    if (kind === "render") {
      if (!parentId) throw HttpError.conflict("Only the renderer can create a report.");
      const old = renderSchema.parse(content);
      if (
        old.soundId !==
          row.steps.find((s) => s.kind === "sound")?.artefacts[0]?.currentVersion?.id ||
        old.animationId !==
          row.steps.find((s) => s.kind === "scenes")?.artefacts[0]?.currentVersion?.id
      )
        throw HttpError.conflict("This version used different inputs.");
    }
    if (kind === "styleframes") checkFrames(row, content);
    if (kind === "sound" && !trusted) {
      // The creator skips or restores picks and comments; sounds are added through their upload.
      const before = soundSchema.safeParse(
        row.steps.find((s) => s.kind === "sound")?.artefacts[0]?.currentVersion?.content,
      ).data;
      const after = soundSchema.safeParse(content).data;
      if (!before || !after || !soundReviewOnly(before, after))
        throw HttpError.conflict("Only skipping new sounds and comments can be changed here.");
    }
    if (kind === "scenes") {
      // The creator reviews batches; only the writer changes previews and findings.
      const before = animationSchema.safeParse(
        row.steps.find((s) => s.kind === "scenes")?.artefacts[0]?.currentVersion?.content,
      ).data;
      const after = animationSchema.safeParse(content).data;
      if (!before || !after || !reviewOnly(before, after))
        throw HttpError.conflict("Only batch reviews and comments can be changed here.");
    }
    const schema =
      kind === "voice" && parentId
        ? narrationSchema
        : (STEP_CONTENT as Partial<Record<StepKind, z.ZodType>>)[kind];
    if (!schema) throw HttpError.conflict(`${LABEL[kind]} can't be edited yet.`);
    if (kind === "beats") {
      // The cold open's beats are the chosen hook's lines and stay as written. The length and
      // the surprise gaps are shown on the sheet, never enforced: the creator decides.
      const { beats } = beatsContentSchema.parse(content);
      const version = row.steps.find((s) => s.kind === "hooks")?.artefacts[0]?.currentVersion;
      const hook = hooksContentSchema.safeParse(version?.content).data?.hooks[
        version?.choice ?? -1
      ];
      if (!hook || !opensWithHook(beats, hook))
        throw HttpError.conflict("The opening changed. Write the beat sheet again.");
    }
    const parsed = schema.safeParse(content);
    if (!parsed.success)
      throw HttpError.validation(
        parsed.error.issues.map((i) => ({
          path: `content.${i.path.join(".")}`,
          message: i.message,
        })),
        "That content doesn't fit this step.",
      );
    if (kind === "publish") kitFor(row, parsed.data);
    const step = row.steps.find((s) => s.kind === kind)!;
    await db.$transaction(async (tx) => {
      await act(tx, row, kind, "edit", expected);
      const artefact =
        step.artefacts[0] ??
        (await tx.artefact.create({
          data: { stepId: step.id, kind: kind === "voice" ? "voice" : ARTEFACT_OF[kind]! },
        }));
      const last = await tx.artefactVersion.aggregate({
        where: { artefactId: artefact.id },
        _max: { n: true },
      });
      const version = await tx.artefactVersion.create({
        data: {
          artefactId: artefact.id,
          n: (last._max.n ?? 0) + 1,
          parentVersionId: parentId ?? artefact.currentVersionId,
          content: parsed.data as Prisma.InputJsonValue,
          createdBy: "user",
          note,
        },
      });
      await tx.artefact.update({
        where: { id: artefact.id },
        data: { currentVersionId: version.id },
      });
    });
    void publish(workspaceId, {
      type: "step",
      projectId: row.id,
      step: kind,
      state: "awaiting_review",
    });
  }

  router.post(`${stepPath}/versions`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const body = saveVersionBodySchema.parse(req.body);
    await saveVersion(
      workspaceId,
      row,
      kind,
      body.version,
      body.content,
      body.note ?? "Edited by hand",
      null,
    );
    res.status(201).json(await reply(workspaceId, row.id));
  });

  router.post(`${stepPath}/versions/:n/restore`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await project(workspaceId, req.params.projectId);
    const kind = stepKind(req.params.kind);
    const body = stepActionBodySchema.parse(req.body);
    const n = z.coerce.number().int().min(1).safeParse(req.params.n);
    const step = row.steps.find((s) => s.kind === kind)!;
    const old =
      n.success && step.artefacts[0]
        ? await db.artefactVersion.findUnique({
            where: { artefactId_n: { artefactId: step.artefacts[0].id, n: n.data } },
          })
        : null;
    if (!old) throw HttpError.notFound("No version with that number.");
    await saveVersion(
      workspaceId,
      row,
      kind,
      body.version,
      old.content,
      `Restored version ${old.n}`,
      old.id,
    );
    res.status(201).json(await reply(workspaceId, row.id));
  });

  // ─── Topic queue ─────────────────────────────────────────────────────────

  async function queueOf(workspaceId: string) {
    return db.topicQueueItem.findMany({
      where: { workspaceId, projectId: null },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
  }

  async function renumber(workspaceId: string, ids: string[]) {
    await db.$transaction(
      ids.map((id, i) =>
        db.topicQueueItem.updateMany({
          where: { id, workspaceId },
          data: { position: position(i) },
        }),
      ),
    );
  }

  router.get("/workspaces/:workspaceId/topic-queue", async (req, res) => {
    const workspaceId = workspaceOf(req);
    res
      .set("Cache-Control", "no-store")
      .json({ queue: (await queueOf(workspaceId)).map(topicView) });
  });

  router.post("/workspaces/:workspaceId/topic-queue", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = saveTopicBodySchema
      .extend({ index: z.number().int().min(0).optional() })
      .parse(req.body);
    const queue = await queueOf(workspaceId);
    const created = await db.topicQueueItem.create({
      data: {
        workspaceId,
        title: body.title,
        pitch: { hook: body.hook },
        position: position(queue.length),
      },
    });
    if (body.index !== undefined && body.index < queue.length) {
      const ids = queue.map((q) => q.id);
      ids.splice(body.index, 0, created.id);
      await renumber(workspaceId, ids);
    }
    void publish(workspaceId, { type: "queue" });
    res.status(201).json({ queue: (await queueOf(workspaceId)).map(topicView), id: created.id });
  });

  router.patch("/workspaces/:workspaceId/topic-queue/:itemId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = saveTopicBodySchema.parse(req.body);
    const id = uuid.safeParse(req.params.itemId);
    const updated = id.success
      ? await db.topicQueueItem.updateMany({
          where: { id: id.data, workspaceId, projectId: null },
          data: { title: body.title, pitch: { hook: body.hook } },
        })
      : { count: 0 };
    if (!updated.count) throw HttpError.notFound("This topic was removed. Reload the queue.");
    void publish(workspaceId, { type: "queue" });
    res.json({ queue: (await queueOf(workspaceId)).map(topicView) });
  });

  router.delete("/workspaces/:workspaceId/topic-queue/:itemId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const id = uuid.safeParse(req.params.itemId);
    if (id.success)
      await db.topicQueueItem.deleteMany({ where: { id: id.data, workspaceId, projectId: null } });
    void publish(workspaceId, { type: "queue" });
    res.json({ queue: (await queueOf(workspaceId)).map(topicView) });
  });

  router.put("/workspaces/:workspaceId/topic-queue/order", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { ids } = orderTopicsBodySchema.parse(req.body);
    const queue = await queueOf(workspaceId);
    const same =
      ids.length === queue.length &&
      queue.every((q) => ids.includes(q.id)) &&
      new Set(ids).size === ids.length;
    if (!same) throw HttpError.conflict("The queue changed. Reload it and try again.");
    await renumber(workspaceId, ids);
    void publish(workspaceId, { type: "queue" });
    res.json({ queue: (await queueOf(workspaceId)).map(topicView) });
  });

  // ─── Jobs (F23) ──────────────────────────────────────────────────────────

  router.get("/jobs", async (req, res) => {
    const query = pageQuerySchema
      .extend({
        state: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]).optional(),
        /** The older form: the first `limit` jobs. */
        limit: z.coerce.number().int().min(1).max(200).optional(),
      })
      .parse(req.query);
    const where = query.state ? { state: query.state } : {};
    const take = query.limit ?? query.pageSize;
    const [rows, total] = await Promise.all([
      db.job.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: query.limit ? 0 : (query.page - 1) * query.pageSize,
        take,
        include: {
          step: { include: { project: { select: { id: true, title: true } } } },
          clip: { select: { id: true, title: true } },
          speech: { select: { id: true, title: true } },
        },
      }),
      db.job.count({ where }),
    ]);
    const jobs: JobListItem[] = rows.map((j) => {
      const error = jobErrorSchema.safeParse(j.error);
      return {
        id: j.id,
        queue: j.queue,
        kind: j.kind,
        state: j.state,
        progress: j.progress,
        phase: j.phase,
        error: error.success ? error.data : null,
        createdAt: j.createdAt.toISOString(),
        startedAt: j.startedAt?.toISOString() ?? null,
        finishedAt: j.finishedAt?.toISOString() ?? null,
        project: j.step ? { id: j.step.project.id, title: j.step.project.title } : null,
        step: j.step?.kind ?? null,
        clip: j.clip ? { id: j.clip.id, title: j.clip.title } : null,
        speech: j.speech ? { id: j.speech.id, title: j.speech.title } : null,
      };
    });
    res.set("Cache-Control", "no-store").json({ jobs, total });
  });

  // ─── Live events over SSE (F23) ──────────────────────────────────────────

  router.get("/workspaces/:workspaceId/events", (req, res) => {
    const workspaceId = workspaceOf(req);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write("retry: 3000\n\n");
    const unsubscribe = events.subscribe(
      workspaceId,
      req.get("last-event-id") ?? undefined,
      (id, event) => {
        res.write(`id: ${id}\ndata: ${JSON.stringify(event)}\n\n`);
      },
    );
    const beat = setInterval(() => res.write(": keep-alive\n\n"), deps.heartbeatMs ?? 20_000);
    req.on("close", () => {
      clearInterval(beat);
      unsubscribe();
    });
  });

  return router;
}
