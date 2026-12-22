import { randomUUID } from "node:crypto";
import { removeFolders } from "../files";
import type { Database } from "@animatrix/db";
import {
  CLI_PROVIDERS,
  clipContentSchema,
  clipFormatSchema,
  clipTitle,
  createClipBodySchema,
  generateClipBodySchema,
  jobErrorSchema,
  pageQuerySchema,
  readStageChain,
  renderClipBodySchema,
  type ClipQuality,
  type ClipView,
  type StudioEvent,
} from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { requireHost } from "../ai/host";
import type { EnqueueLlmJob } from "../ai/routes";
import { resolveWorkspace } from "../ai/workspace";
import type { EventBus } from "../projects/events";

export interface ClipRouteDeps {
  db: Database;
  mode: "full" | "demo";
  enqueue: EnqueueLlmJob;
  storage?: LocalStorage;
  events: EventBus;
}

const uuid = z.uuid();
const ACTIVE = ["queued", "running"] as const;
const jobSelect = {
  id: true,
  kind: true,
  state: true,
  progress: true,
  phase: true,
  error: true,
  createdAt: true,
} as const;
const include = { jobs: { orderBy: { createdAt: "desc" as const }, take: 1, select: jobSelect } };

type ClipRow = {
  id: string;
  title: string;
  script: string;
  seconds: number;
  format: string;
  content: unknown;
  createdAt: Date;
  updatedAt: Date;
  jobs: {
    id: string;
    kind: string;
    state: (typeof ACTIVE)[number] | "succeeded" | "failed" | "cancelled";
    progress: number;
    phase: string | null;
    error: unknown;
    createdAt: Date;
  }[];
};

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

const base = (clipId: string) => `/api/v1/workspaces/current/clips/${clipId}/media`;

export function toClipView(row: ClipRow): ClipView {
  const content = clipContentSchema.parse(row.content);
  const format = clipFormatSchema.catch("explainer").parse(row.format);
  const made = content.madeFrom;
  const job = row.jobs[0];
  const kind = job?.kind === "clip_render" ? "clip_render" : "clip_generate";
  return {
    id: row.id,
    title: row.title,
    script: row.script,
    seconds: row.seconds,
    format,
    tone: content.tone,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    preview: content.preview ? `${base(row.id)}/preview-r${content.revision}.mp4` : null,
    renders: content.renders
      .toSorted((a, b) => b.at.localeCompare(a.at))
      .map((r) => ({
        quality: r.quality,
        url: `${base(row.id)}/${r.quality}-r${r.revision}.mp4`,
        bytes: r.bytes,
        current: r.revision === content.revision,
        at: r.at,
      })),
    outOfDate: Boolean(
      made &&
      (made.script !== row.script ||
        made.seconds !== row.seconds ||
        made.format !== format ||
        made.tone !== content.tone),
    ),
    summary: content.summary,
    warnings: content.warnings,
    revision: content.revision,
    job: job
      ? {
          id: job.id,
          kind,
          state: job.state,
          progress: job.progress,
          phase: job.phase,
          error: jobErrorSchema.nullable().catch(null).parse(job.error),
          createdAt: job.createdAt.toISOString(),
        }
      : null,
  };
}

/**
 * Animation on its own (outside a project): write a script, pick a length, shape and tone, and the
 * animator writes the scenes; then render them in full. Jobs run on the host worker.
 */
export function clipsRouter(deps: ClipRouteDeps): Router {
  const router = Router();
  const { db } = deps;
  if (deps.mode === "demo") return router;
  const path = "/workspaces/:workspaceId/clips";

  const publish = (workspaceId: string, event: StudioEvent) =>
    deps.events.publish(workspaceId, event).catch(() => undefined);

  async function clip(workspaceId: string, id: unknown) {
    const parsed = uuid.safeParse(id);
    const row = parsed.success
      ? await db.clip.findFirst({ where: { id: parsed.data, workspaceId, deletedAt: null }, include }) // prettier-ignore
      : null;
    if (!row) throw HttpError.notFound("No animation with that id.");
    return row as ClipRow;
  }

  /** The Animation stage's models: a coding agent must be among them. */
  async function chainFor(req: Request, workspaceId: string) {
    const chain = await readStageChain("scenes", (key) =>
      db.stageModelSetting.findMany({
        where: { workspaceId, stage: key },
        orderBy: { fallbackOrder: "asc" },
        select: { providerCredential: { select: { provider: true } } },
      }),
    );
    if (!chain.length)
      throw HttpError.conflict("Choose a model for Animation in AI providers → Step models first.");
    if (!chain.some((c) => ["claudeCode", "codex"].includes(c.providerCredential.provider)))
      throw HttpError.conflict(
        "Animation needs Claude Code or Codex in Step models: the model writes the scene files.",
      );
    const cli = chain.some((c) => CLI_PROVIDERS.some((p) => p === c.providerCredential.provider));
    if (cli) requireHost(req);
    return { cli };
  }

  async function start(
    req: Request,
    workspaceId: string,
    clipId: string,
    job:
      | { kind: "clip_generate"; note?: string | undefined; cli: boolean }
      | { kind: "clip_render"; quality: ClipQuality },
  ) {
    const jobId = randomUUID();
    await db.$transaction(async (tx) => {
      // One job per animation at a time: the scenes live in one workspace.
      const busy = await tx.job.count({ where: { clipId, state: { in: [...ACTIVE] } } });
      if (busy) throw HttpError.conflict("This animation is already working. Wait or cancel it.");
      await tx.job.create({
        data: {
          id: jobId,
          clipId,
          queue: job.kind === "clip_render" ? "render" : "llm",
          kind: job.kind,
          requestId: req.requestId,
        },
      });
      await tx.clip.update({ where: { id: clipId }, data: { updatedAt: new Date() } });
    });
    try {
      await deps.enqueue(
        job.kind === "clip_render"
          ? { kind: "clip_render", workspaceId, jobId, clipId, quality: job.quality }
          : {
              kind: "clip_generate",
              workspaceId,
              jobId,
              clipId,
              ...(job.note ? { note: job.note } : {}),
              ...(job.cli ? { allowCli: true as const } : {}),
            },
      );
    } catch {
      const error = { code: "queue", message: "The job queue is unavailable." };
      await db.job.update({
        where: { id: jobId },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      throw HttpError.unavailable(error.message);
    }
    void publish(workspaceId, { type: "clip", clipId, jobId, state: "queued" });
  }

  router.get(path, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { page, pageSize } = pageQuerySchema.parse(req.query);
    const where = { workspaceId, deletedAt: null };
    const [rows, total] = await Promise.all([
      db.clip.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include,
      }),
      db.clip.count({ where }),
    ]);
    res
      .set("Cache-Control", "no-store")
      .json({ clips: (rows as ClipRow[]).map(toClipView), total });
  });

  router.post(path, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = createClipBodySchema.parse(req.body);
    const { cli } = await chainFor(req, workspaceId);
    const created = await db.clip.create({
      data: {
        workspaceId,
        title: body.title || clipTitle(body.script),
        script: body.script,
        seconds: body.seconds,
        format: body.format,
        content: clipContentSchema.parse({ tone: body.tone }),
      },
    });
    await start(req, workspaceId, created.id, { kind: "clip_generate", cli });
    res.status(202).json(toClipView(await clip(workspaceId, created.id)));
  });

  router.get(`${path}/:clipId`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    res.set("Cache-Control", "no-store").json(toClipView(await clip(workspaceId, req.params.clipId))); // prettier-ignore
  });

  router.post(`${path}/:clipId/generate`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await clip(workspaceId, req.params.clipId);
    const body = generateClipBodySchema.parse(req.body);
    const { cli } = await chainFor(req, workspaceId);
    if ([body.script, body.seconds, body.format, body.tone].some((v) => v !== undefined)) {
      if (row.jobs[0] && ACTIVE.some((s) => s === row.jobs[0]!.state))
        throw HttpError.conflict("This animation is already working. Wait or cancel it.");
      await db.clip.update({
        where: { id: row.id },
        data: {
          ...(body.script !== undefined ? { script: body.script } : {}),
          ...(body.seconds !== undefined ? { seconds: body.seconds } : {}),
          ...(body.format !== undefined ? { format: body.format } : {}),
          ...(body.tone !== undefined
            ? { content: { ...clipContentSchema.parse(row.content), tone: body.tone } }
            : {}),
        },
      });
    }
    await start(req, workspaceId, row.id, { kind: "clip_generate", note: body.note, cli });
    res.status(202).json(toClipView(await clip(workspaceId, row.id)));
  });

  router.post(`${path}/:clipId/render`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await clip(workspaceId, req.params.clipId);
    const { quality } = renderClipBodySchema.parse(req.body);
    if (!clipContentSchema.parse(row.content).preview)
      throw HttpError.conflict("Generate the animation before rendering it.");
    requireHost(req);
    await start(req, workspaceId, row.id, { kind: "clip_render", quality });
    res.status(202).json(toClipView(await clip(workspaceId, row.id)));
  });

  router.post(`${path}/:clipId/cancel`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await clip(workspaceId, req.params.clipId);
    // The worker checks this every 2 s, stops, and keeps nothing.
    await db.job.updateMany({
      where: { clipId: row.id, state: { in: [...ACTIVE] } },
      data: { state: "cancelled", finishedAt: new Date() },
    });
    void publish(workspaceId, { type: "clip", clipId: row.id, state: "cancelled" });
    res.json(toClipView(await clip(workspaceId, row.id)));
  });

  router.delete(`${path}/:clipId`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await clip(workspaceId, req.params.clipId);
    await db.$transaction([
      db.job.updateMany({
        where: { clipId: row.id, state: { in: [...ACTIVE] } },
        data: { state: "cancelled", finishedAt: new Date() },
      }),
      db.clip.delete({ where: { id: row.id } }),
    ]);
    // A cancelled job may still be writing; the worker removes anything it leaves behind.
    const freedBytes = await removeFolders(deps.storage, [`clips/${row.id}`], req.log);
    void publish(workspaceId, { type: "clip", clipId: row.id, state: "deleted" });
    res.json({ freedBytes });
  });

  router.get(`${path}/:clipId/media/:file`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await clip(workspaceId, req.params.clipId);
    const content = clipContentSchema.parse(row.content);
    const file = req.params.file;
    const key =
      file === `preview-r${content.revision}.mp4`
        ? content.preview
        : content.renders.find((r) => file === `${r.quality}-r${r.revision}.mp4`)?.key;
    if (!key || !deps.storage) throw HttpError.notFound("No video with that name.");
    if (!(await deps.storage.exists(key))) throw HttpError.notFound("The video file is missing.");
    if (req.query.download === "1") {
      const name = row.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "animation"; // prettier-ignore
      res.attachment(`${name}-${file.replace(/-r\d+/, "")}`);
    }
    res
      .set("Cache-Control", "private, no-store")
      .type("video/mp4")
      .sendFile(deps.storage.path(key), { dotfiles: "allow" });
  });

  return router;
}
