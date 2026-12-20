import { randomUUID } from "node:crypto";
import {
  catalogueModel,
  deleteOllamaModel,
  CATALOGUE_CHECKED,
  classTiers,
  libraryUrl,
  LOCAL_CATALOGUE,
  probeLocal,
  withCapability,
} from "@animatrix/ai";
import { fitFor, memoryNeedGb, type Hardware } from "@animatrix/ai/hardware";
import type { ModelCapability, Prisma } from "@animatrix/db";
import {
  deleteLocalModelQuerySchema,
  localJobProgressSchema,
  putHardwareBodySchema,
  startCheckBodySchema,
  startDownloadBodySchema,
  type AiStage,
  type CapabilityView,
  type DeletedLocalModel,
  type HardwareView,
  type JobView,
  type LocalJobProgress,
  type LocalModelView,
  type LocalSetup,
} from "@animatrix/shared";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import type { AiRouteDeps } from "./routes";
import { resolveWorkspace } from "./workspace";

/** Free space to leave on the disk after a download, on top of the model itself. */
const DISK_MARGIN_MB = 1024;
/** The graphics card doesn't change while the app runs; re-read it every few minutes. */
const HARDWARE_TTL_MS = 5 * 60_000;

const ACTIVE = ["queued", "running"] as const;
const LOCAL_KINDS = ["pull_model", "check_model"];

const manualHardware = z.object({ vramGb: z.number(), unified: z.boolean() });

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

export function capabilityView(row: ModelCapability): CapabilityView {
  return {
    provider: row.provider as CapabilityView["provider"],
    model: row.model,
    jsonPasses: row.jsonPasses,
    jsonTries: row.jsonTries,
    contextOk: row.contextOk,
    tokensPerSec: row.tokensPerSec,
    verdict: row.tier === "weak" ? "weak" : "ok",
    checkedAt: row.checkedAt.toISOString(),
  };
}

/**
 * Local model setup (F04, M2b): what this computer can run, recommended downloads with their
 * fit, downloads and checks as jobs. Full mode only; the AI router doesn't mount it in demo.
 */
export function localSetupRouter(
  deps: AiRouteDeps & { detectHardware: () => Promise<Hardware> },
): Router {
  const router = Router();
  const { db } = deps;
  let cached: { at: number; value: Promise<Hardware> } | null = null;
  const detected = () => {
    if (!cached || Date.now() - cached.at > HARDWARE_TTL_MS) {
      const value = deps
        .detectHardware()
        .catch((): Hardware => ({ gpu: null, ramMb: 0, freeDiskMb: null }));
      cached = { at: Date.now(), value };
    }
    return cached.value;
  };

  async function hardware(workspaceId: string): Promise<HardwareView> {
    const [hw, workspace] = await Promise.all([
      detected(),
      db.workspace.findUnique({ where: { id: workspaceId }, select: { profile: true } }),
    ]);
    const manual = manualHardware.safeParse(
      (workspace?.profile as { hardware?: unknown } | null)?.hardware,
    );
    if (manual.success) {
      return {
        gpu:
          manual.data.vramGb > 0
            ? {
                vendor: "manual",
                name: manual.data.unified ? "Shared memory (Apple silicon)" : "Graphics card",
                vramMb: Math.round(manual.data.vramGb * 1024),
                unified: manual.data.unified,
              }
            : null,
        ramMb: hw.ramMb,
        freeDiskMb: hw.freeDiskMb,
        source: "manual",
      };
    }
    return { ...hw, source: hw.gpu ? "detected" : "none" };
  }

  async function activeJobs() {
    const jobs = await db.job.findMany({
      where: { kind: { in: LOCAL_KINDS }, state: { in: [...ACTIVE] } },
      orderBy: { createdAt: "asc" },
    });
    return jobs.flatMap((job) => {
      const progress = localJobProgressSchema.safeParse(job.result);
      return progress.success ? [{ id: job.id, kind: job.kind, progress: progress.data }] : [];
    });
  }

  async function setup(workspaceId: string): Promise<LocalSetup> {
    // Read jobs first so a just-finished check cannot disappear before we see its result.
    const jobs = await activeJobs();
    const [hw, ollama, capabilities] = await Promise.all([
      hardware(workspaceId),
      probeLocal("ollama", deps.localUrls.ollama, deps.fetch),
      db.modelCapability.findMany({ where: { provider: { in: ["ollama", "lmstudio"] } } }),
    ]);
    const installed = new Set(ollama.models.map((m) => m.id));
    const checks = new Map(
      capabilities.map((c) => [`${c.provider}/${c.model}`, capabilityView(c)]),
    );
    const fitInput = {
      vramGb: (hw.gpu?.vramMb ?? 0) / 1024,
      ramGb: hw.ramMb / 1024,
      unified: hw.gpu?.unified ?? false,
    };
    const models: LocalModelView[] = LOCAL_CATALOGUE.map((m) => {
      const needGb = memoryNeedGb(m);
      const capability = checks.get(`ollama/${m.id}`) ?? null;
      const job = jobs.find((j) => j.progress.provider === "ollama" && j.progress.model === m.id);
      return {
        id: m.id,
        label: m.label,
        paramsB: m.paramsB,
        ...(m.activeB !== undefined ? { activeB: m.activeB } : {}),
        downloadGb: m.downloadGb,
        contextK: m.contextK,
        licence: m.licence,
        libraryUrl: libraryUrl(m.id),
        notes: m.notes,
        needGb,
        fit: fitFor(needGb, fitInput),
        tiers: withCapability(classTiers(m.class), capability?.verdict),
        installed: installed.has(m.id),
        capability,
        job: job ? { id: job.id, kind: job.kind, progress: job.progress } : null,
      };
    });
    return {
      hardware: hw,
      ollama: {
        reachable: ollama.reachable,
        baseUrl: ollama.baseUrl,
        ...(ollama.version ? { version: ollama.version } : {}),
        ...(ollama.hint ? { hint: ollama.hint } : {}),
      },
      catalogueChecked: CATALOGUE_CHECKED,
      models,
      capabilities: [...checks.values()],
      checks: jobs
        .filter(
          (j) =>
            j.kind === "check_model" &&
            (j.progress.provider !== "ollama" || !catalogueModel(j.progress.model)),
        )
        .map((j) => ({ id: j.id, provider: j.progress.provider, progress: j.progress })),
    };
  }

  async function startJob(
    kind: "pull_model" | "check_model",
    workspaceId: string,
    model: string,
    provider: "ollama" | "lmstudio",
    requestId: string,
  ) {
    const jobId = randomUUID();
    const progress: LocalJobProgress = {
      provider,
      model,
      phase: "queued",
      status: "",
      completed: 0,
      total: 0,
      capability: null,
    };
    await db.job.create({ data: { id: jobId, queue: "llm", kind, requestId, result: progress } });
    try {
      await deps.enqueue(
        kind === "pull_model"
          ? { kind, jobId, workspaceId, model }
          : { kind, jobId, workspaceId, provider, model },
      );
    } catch {
      await db.job.update({
        where: { id: jobId },
        data: {
          state: "failed",
          finishedAt: new Date(),
          error: { code: "queue", message: "The job queue isn't reachable." },
        },
      });
      throw HttpError.unavailable("The job queue isn't reachable. Check that Redis is running.");
    }
    return jobId;
  }

  router.get("/workspaces/:workspaceId/local/setup", async (req, res) => {
    res.set("Cache-Control", "no-store").json(await setup(workspaceOf(req)));
  });

  router.put("/workspaces/:workspaceId/hardware", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = putHardwareBodySchema.parse(req.body);
    const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    const profile: Prisma.InputJsonObject & { hardware?: Prisma.InputJsonObject } = {
      ...((workspace.profile as Prisma.JsonObject | null) ?? {}),
    };
    if ("clear" in body) delete profile.hardware;
    else profile.hardware = { vramGb: body.vramGb, unified: body.unified };
    await db.workspace.update({ where: { id: workspaceId }, data: { profile: profile } });
    res.json(await hardware(workspaceId));
  });

  router.post("/workspaces/:workspaceId/local/downloads", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { model } = startDownloadBodySchema.parse(req.body);
    const entry = catalogueModel(model);
    if (!entry) {
      throw HttpError.validation([
        { path: "model", message: "That model isn't on the recommended list." },
      ]);
    }
    const ollama = await probeLocal("ollama", deps.localUrls.ollama, deps.fetch);
    if (!ollama.reachable) {
      throw HttpError.conflict(
        `Ollama isn't running, so nothing can be downloaded. ${ollama.hint ?? ""}`.trim(),
      );
    }
    if (ollama.models.some((m) => m.id === model))
      throw HttpError.conflict(`${entry.label} is already downloaded.`);
    const running = (await activeJobs()).find(
      (j) => j.progress.provider === "ollama" && j.progress.model === model,
    );
    if (running) throw HttpError.conflict(`${entry.label} is already downloading.`);
    // Refuse before starting rather than fill the disk halfway (F04-T18).
    const { freeDiskMb } = await hardware(workspaceId);
    const needMb = Math.ceil(entry.downloadGb * 1024) + DISK_MARGIN_MB;
    if (freeDiskMb !== null && freeDiskMb < needMb) {
      throw HttpError.conflict(
        `Not enough free space: ${entry.label} needs about ${Math.ceil(needMb / 1024)} GB and ${(freeDiskMb / 1024).toFixed(1)} GB is free.`,
      );
    }
    const jobId = await startJob("pull_model", workspaceId, model, "ollama", req.requestId);
    res.status(202).json({ jobId });
  });

  // Deletes a model Ollama downloaded, freeing its disk space. Steps that use it lose it (they
  // move to their next fallback) only once the creator has confirmed, with `release=1`.
  router.delete("/workspaces/:workspaceId/local/models", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { model, release } = deleteLocalModelQuerySchema.parse(req.query);
    const busy = (await activeJobs()).find(
      (j) => j.progress.provider === "ollama" && j.progress.model === model,
    );
    if (busy)
      throw HttpError.conflict(
        busy.kind === "pull_model"
          ? `${model} is still downloading. Cancel the download first.`
          : `${model} is being checked. Wait for the check or cancel it first.`,
      );
    const using = await db.stageModelSetting.findMany({
      where: { workspaceId, model, providerCredential: { provider: "ollama" } },
      select: { id: true, stage: true },
    });
    const stages = [...new Set(using.map((u) => u.stage as AiStage))];
    if (stages.length && !release)
      throw HttpError.conflict(
        `${stages.join(", ")} ${stages.length === 1 ? "uses" : "use"} ${model}. Confirm to remove it from ${stages.length === 1 ? "that step" : "those steps"} too.`,
      );
    const freedBytes = await deleteOllamaModel({
      baseUrl: deps.localUrls.ollama,
      model,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
    });
    await db.$transaction([
      db.stageModelSetting.deleteMany({ where: { id: { in: using.map((u) => u.id) } } }),
      // Its check results describe a model that isn't here any more.
      db.modelCapability.deleteMany({ where: { provider: "ollama", model } }),
    ]);
    const reply: DeletedLocalModel = { freedBytes, released: stages };
    res.json(reply);
  });

  router.post("/workspaces/:workspaceId/local/checks", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { provider, model } = startCheckBodySchema.parse(req.body);
    const runtime = await probeLocal(provider, deps.localUrls[provider], deps.fetch);
    if (!runtime.reachable)
      throw HttpError.conflict(runtime.error ?? "The local runtime isn't running.");
    if (!runtime.models.some((m) => m.id === model)) {
      throw HttpError.validation([{ path: "model", message: "That model isn't installed." }]);
    }
    if (
      (await activeJobs()).some(
        (j) => j.progress.provider === provider && j.progress.model === model,
      )
    ) {
      throw HttpError.conflict("That model is already being downloaded or checked.");
    }
    const jobId = await startJob("check_model", workspaceId, model, provider, req.requestId);
    res.status(202).json({ jobId });
  });

  router.post("/jobs/:jobId/cancel", async (req, res) => {
    const parsed = z.uuid().safeParse(req.params.jobId);
    const job = parsed.success ? await db.job.findUnique({ where: { id: parsed.data } }) : null;
    if (!job) throw HttpError.notFound("No job with that id.");
    if (!(ACTIVE as readonly string[]).includes(job.state)) {
      throw HttpError.conflict("That job has already finished.");
    }
    // The worker notices within a second or two and stops (ARCHITECTURE.md section 7.4a).
    const progress = localJobProgressSchema.safeParse(job.result);
    const [updated] = await db.job.updateManyAndReturn({
      where: { id: job.id, state: { in: [...ACTIVE] } },
      data: {
        state: "cancelled",
        finishedAt: new Date(),
        ...(progress.success ? { result: { ...progress.data, phase: "cancelled" } } : {}),
      },
    });
    if (!updated) throw HttpError.conflict("That job has already finished.");
    const view: JobView = {
      id: updated.id,
      kind: updated.kind,
      state: updated.state,
      createdAt: updated.createdAt.toISOString(),
      startedAt: updated.startedAt?.toISOString() ?? null,
      finishedAt: updated.finishedAt?.toISOString() ?? null,
      result: updated.result ?? null,
      error: (updated.error as JobView["error"]) ?? null,
    };
    res.json(view);
  });

  return router;
}
