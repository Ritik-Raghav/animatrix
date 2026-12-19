import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { Hardware } from "@animatrix/ai/hardware";
import type { Database } from "@animatrix/db";
import {
  jobErrorSchema,
  LOCAL_VOICE_ENV_GB,
  LOCAL_VOICE_MODELS,
  localVoiceVerdict,
  type LocalVoiceView,
  type TtsJobData,
} from "@animatrix/shared";
import {
  forgetPython,
  freeMb,
  hubCache,
  installer,
  modelInstalled,
  readRuntime,
  runtimeDir,
  serverStatus,
  voicePython,
} from "@animatrix/tts/runtime";
import { Router, type Request } from "express";
import { HttpError } from "../../errors";
import { requireHost } from "../ai/host";
import { resolveWorkspace } from "../ai/workspace";

export interface LocalVoiceDeps {
  db: Database;
  enqueue: (data: TtsJobData) => Promise<void>;
  ttsUrl: string;
  /** Where Animatrix keeps its own voice environment (the data folder). */
  dataDir: string;
  detectHardware: () => Promise<Hardware>;
  /** The creator's own voice environment, if they set one (PIPELINE_PYTHON). */
  ownPython?: string | undefined;
  fetch?: typeof fetch;
  /** What can build the environment (tests replace it). */
  installer?: typeof installer;
  /** Free space where the models go (tests replace it). */
  freeMb?: typeof freeMb;
}

const ACTIVE = ["queued", "running"] as const;

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

/**
 * The local voice on this computer (AI providers → Voice → Local voice): what's installed,
 * whether this computer should run it, and the install job. Host only: it reads the machine
 * and installs software on it.
 */
export function localVoiceRouter(deps: LocalVoiceDeps): Router {
  const router = Router();
  const { db } = deps;
  const path = "/workspaces/:workspaceId/voice/local";

  async function view(workspaceId: string): Promise<LocalVoiceView> {
    const [hardware, runtime, server, tools, job, provider, managed] = await Promise.all([
      deps.detectHardware().catch((): Hardware => ({ gpu: null, ramMb: 0, freeDiskMb: null })),
      voicePython(deps.dataDir, deps.ownPython),
      serverStatus(deps.ttsUrl, deps.fetch),
      (deps.installer ?? installer)(),
      db.job.findFirst({ where: { kind: "voice_setup" }, orderBy: { createdAt: "desc" } }),
      db.providerCredential.findFirst({ where: { workspaceId, kind: "tts", provider: "qwenLocal" } }), // prettier-ignore
      readRuntime(deps.dataDir),
    ]);
    const cache = hubCache();
    const models = await Promise.all(
      LOCAL_VOICE_MODELS.map(async (m) => ({ ...m, installed: await modelInstalled(m.id, cache) })),
    );
    const disk = await (deps.freeMb ?? freeMb)(cache);
    // Inside Docker the API can't see the card; the voice container reports the one it runs on.
    const gpu = hardware.gpu
      ? { vendor: hardware.gpu.vendor, name: hardware.gpu.name, vramMb: hardware.gpu.vramMb }
      : server?.gpu
        ? { vendor: "nvidia", name: server.gpu.name, vramMb: server.gpu.vram_mb }
        : null;
    // A voice server that answers proves an environment, even one in another container.
    const envInstalled = Boolean(runtime) || Boolean(server);
    const missingModelsGb = models.filter((m) => !m.installed).reduce((n, m) => n + m.downloadGb, 0); // prettier-ignore
    const { verdict, reason, needGb } = localVoiceVerdict({
      gpu,
      freeDiskMb: disk,
      envInstalled,
      missingModelsGb,
      canBuildEnv: Boolean(tools.uv || tools.python),
    });
    return {
      gpu,
      freeDiskMb: disk,
      environment: {
        installed: envInstalled,
        source: runtime?.source ?? null,
        sizeGb: LOCAL_VOICE_ENV_GB,
      },
      models: models.map((m) => ({ ...m })),
      server: { url: deps.ttsUrl, running: Boolean(server), model: server?.model ?? null },
      verdict,
      reason,
      needGb,
      connected: Boolean(provider),
      canUninstall: Boolean(managed),
      job: job
        ? {
            id: job.id,
            state: job.state,
            progress: job.progress,
            phase: job.phase,
            error: jobErrorSchema.nullable().catch(null).parse(job.error),
            createdAt: job.createdAt.toISOString(),
          }
        : null,
    };
  }

  router.get(path, async (req, res) => {
    requireHost(req);
    res.set("Cache-Control", "no-store").json(await view(workspaceOf(req)));
  });

  router.post(`${path}/install`, async (req, res) => {
    requireHost(req);
    const workspaceId = workspaceOf(req);
    const current = await view(workspaceId);
    if (current.verdict === "ready") throw HttpError.conflict("The local voice is already installed."); // prettier-ignore
    if (current.verdict !== "install") throw HttpError.conflict(current.reason);
    const jobId = randomUUID();
    await db.$transaction(async (tx) => {
      const busy = await tx.job.count({ where: { kind: "voice_setup", state: { in: [...ACTIVE] } } }); // prettier-ignore
      if (busy) throw HttpError.conflict("The local voice is already installing.");
      await tx.job.create({
        data: { id: jobId, queue: "tts", kind: "voice_setup", requestId: req.requestId },
      });
    });
    try {
      await deps.enqueue({ kind: "voice_setup", jobId, workspaceId });
    } catch {
      const error = { code: "queue", message: "The voice queue is unavailable." };
      await db.job.update({ where: { id: jobId }, data: { state: "failed", finishedAt: new Date(), error } }); // prettier-ignore
      throw HttpError.unavailable("The voice queue is unavailable. Check that the worker is running."); // prettier-ignore
    }
    res.status(202).json(await view(workspaceId));
  });

  router.post(`${path}/cancel`, async (req, res) => {
    requireHost(req);
    // The worker checks every 2 s and stops the download; finished parts are kept.
    await db.job.updateMany({
      where: { kind: "voice_setup", state: { in: [...ACTIVE] } },
      data: { state: "cancelled", finishedAt: new Date() },
    });
    res.json(await view(workspaceOf(req)));
  });

  /** Removes what Animatrix installed: its environment and the models it downloaded. */
  router.delete(path, async (req, res) => {
    requireHost(req);
    const workspaceId = workspaceOf(req);
    const managed = await readRuntime(deps.dataDir);
    if (!managed)
      throw HttpError.conflict("This local voice wasn't installed by Animatrix, so it stays.");
    if (await db.job.count({ where: { kind: "voice_setup", state: { in: [...ACTIVE] } } }))
      throw HttpError.conflict("Cancel the install first.");
    const cache = hubCache();
    for (const id of managed.downloaded)
      await rm(join(cache, `models--${id.replace("/", "--")}`), { recursive: true, force: true });
    await rm(runtimeDir(deps.dataDir), { recursive: true, force: true });
    forgetPython(managed.python);
    res.json(await view(workspaceId));
  });

  return router;
}
