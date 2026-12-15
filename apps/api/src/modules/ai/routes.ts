import { randomUUID } from "node:crypto";
import {
  AuthError,
  createAdapter,
  discoverLocal,
  withCapability,
  isAiError,
  isCloudModelAllowed,
  LLM_REGISTRY,
  modelTiers,
  NO_KEK_MESSAGE,
  ProviderUnavailable,
  publicRegistry,
  RateLimitError,
  type CredentialDeps,
  type ModelInfo,
} from "@animatrix/ai";
import { detectHardware, type Hardware } from "@animatrix/ai/hardware";
import { keyHint, sealSecret, secretContext } from "@animatrix/ai/secrets";
import type { Database } from "@animatrix/db";
import {
  AI_STAGES,
  CLI_PROVIDERS,
  createProviderBodySchema,
  putStageModelsBodySchema,
  samplePitchBodySchema,
  updateProviderBodySchema,
  type AiStage,
  type ConnectionResult,
  type FieldError,
  type JobView,
  type LlmJobData,
  type LlmProviderId,
  type ModelOption,
  type StageModels,
} from "@animatrix/shared";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { adapterFor, toView } from "./credentials";
import { localSetupRouter } from "./local-routes";
import { LOCAL_WORKSPACE, resolveWorkspace } from "./workspace";

/** Puts a job on the `llm` queue. BullMQ in production, a fake in tests. */
export type EnqueueLlmJob = (data: LlmJobData) => Promise<void>;

export interface AiRouteDeps extends CredentialDeps {
  db: Database;
  mode: "full" | "demo";
  enqueue: EnqueueLlmJob;
  /** How long a connection test may take before it counts as unreachable. */
  testTimeoutMs?: number;
  /** Reads the graphics card, RAM and disk. Swapped out in tests. */
  detectHardware?: () => Promise<Hardware>;
}

const uuid = z.uuid();

// An account signed in on this host must never become a remote model endpoint.
function requireHost(req: Request) {
  const local = ["localhost", "127.0.0.1", "::1", "[::1]", "::ffff:127.0.0.1"];
  const origin = req.get("origin");
  if (
    !local.includes(req.socket.remoteAddress ?? "") ||
    !local.includes(req.hostname) ||
    (origin && (!URL.canParse(origin) || !local.includes(new URL(origin).hostname))) ||
    req.get("sec-fetch-site") === "cross-site"
  ) {
    throw HttpError.notFound("CLI accounts are only available on this computer.");
  }
}

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

/** Model options with a tier per stage; cloud lists are already filtered to the allowlist. */
function options(provider: LlmProviderId, models: ModelInfo[]): ModelOption[] {
  return models.flatMap((m) => {
    const tiers = modelTiers(provider, m.id, m.paramsB);
    if (!tiers) return [];
    const label = m.label ?? LLM_REGISTRY[provider].models[m.id]?.label;
    return [{ ...m, ...(label ? { label } : {}), tiers }];
  });
}

/** Turns a failed test into a status and a sentence the creator can act on. */
function failure(err: unknown): Pick<ConnectionResult, "status" | "error" | "hint"> {
  if (err instanceof AuthError)
    return {
      status: "invalid",
      error:
        err.provider && LLM_REGISTRY[err.provider].kind === "cli"
          ? err.message
          : "The provider rejected this key.",
    };
  if (err instanceof RateLimitError) {
    return {
      status: "rate_limited",
      error: "The provider is rate limiting this key. Try again shortly.",
    };
  }
  if (err instanceof ProviderUnavailable) {
    return { status: "unreachable", error: err.message, ...(err.hint ? { hint: err.hint } : {}) };
  }
  if (isAiError(err)) return { status: "unreachable", error: err.message };
  return {
    status: "unreachable",
    error: "The provider gave an answer Animatrix didn't understand.",
  };
}

function connectedDetail(count: number, latencyMs: number, kind: "cloud" | "local" | "cli") {
  if (count === 0) {
    return kind === "local"
      ? "Running, but no language models are installed yet."
      : "Connected, but this key can't use any supported model.";
  }
  return `Connected in ${latencyMs} ms, ${count} ${count === 1 ? "model" : "models"} available.`;
}

export function aiRouter(deps: AiRouteDeps): Router {
  const router = Router();
  const { db } = deps;

  router.get("/registry", (_req, res) => {
    res.set("Cache-Control", "no-store").json(publicRegistry());
  });

  // Demo mode replays recorded runs: no keys are stored and nothing local is probed (F04-T16).
  if (deps.mode === "demo") return router;

  router.get("/workspaces/:workspaceId/cli", async (req, res) => {
    workspaceOf(req);
    requireHost(req);
    const providers = await Promise.all(
      CLI_PROVIDERS.map(async (provider) => {
        try {
          await (deps.createAdapter ?? createAdapter)(provider).testConnection(
            AbortSignal.timeout(deps.testTimeoutMs ?? 12000),
          );
          return { provider, ready: true, detail: "Signed in" };
        } catch (err) {
          return { provider, ready: false, detail: failure(err).error ?? "Sign-in unavailable." };
        }
      }),
    );
    res.set("Cache-Control", "no-store").json({ providers });
  });

  router.use(
    localSetupRouter({ ...deps, detectHardware: deps.detectHardware ?? (() => detectHardware()) }),
  );

  router.get("/workspaces/:workspaceId", (req, res) => {
    workspaceOf(req);
    res.json(LOCAL_WORKSPACE);
  });

  async function credential(workspaceId: string, id: unknown) {
    const parsed = uuid.safeParse(id);
    const row = parsed.success
      ? await db.providerCredential.findFirst({
          where: { id: parsed.data, workspaceId, kind: "llm" },
        })
      : null;
    if (!row) throw HttpError.notFound("No provider with that id.");
    return row;
  }

  router.get("/workspaces/:workspaceId/providers", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const rows = await db.providerCredential.findMany({
      where: { workspaceId, kind: "llm" },
      orderBy: { createdAt: "asc" },
    });
    res.set("Cache-Control", "no-store").json({ providers: rows.map(toView) });
  });

  router.post("/workspaces/:workspaceId/providers", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = createProviderBodySchema.parse(req.body);
    const entry = LLM_REGISTRY[body.provider];
    if (entry.kind === "cli") requireHost(req);
    if (entry.auth === "apiKey" && !body.apiKey) {
      throw HttpError.validation([
        { path: "apiKey", message: `Paste your ${entry.label} API key.` },
      ]);
    }
    if (entry.auth === "none" && body.apiKey) {
      throw HttpError.validation([
        { path: "apiKey", message: `${entry.label} doesn't use an API key.` },
      ]);
    }
    if (entry.kind !== "local" && body.baseUrl) {
      throw HttpError.validation([
        { path: "baseUrl", message: `${entry.label} uses its own address.` },
      ]);
    }
    if (entry.auth === "apiKey" && !deps.keyring) throw HttpError.unavailable(NO_KEK_MESSAGE);

    const taken = new Set(
      (
        await db.providerCredential.findMany({
          where: { workspaceId, provider: body.provider },
          select: { label: true },
        })
      ).map((r) => r.label),
    );
    if (entry.kind === "cli" && taken.size)
      throw HttpError.conflict("This CLI is already connected.");
    let label = body.label ?? entry.label;
    if (body.label && taken.has(label)) {
      throw HttpError.conflict(`You already have a ${entry.label} connection called "${label}".`);
    }
    for (let n = 2; taken.has(label); n++) label = `${entry.label} ${n}`;

    const id = randomUUID();
    const sealed =
      body.apiKey && deps.keyring
        ? sealSecret(body.apiKey, deps.keyring, secretContext(workspaceId, id))
        : null;
    const row = await db.providerCredential.create({
      data: {
        id,
        workspaceId,
        kind: "llm",
        provider: body.provider,
        label,
        ...(sealed ? { ...sealed, keyHint: keyHint(body.apiKey!) } : {}),
        baseUrl: body.baseUrl ?? null,
      },
    });
    res.status(201).json(toView(row));
  });

  router.patch("/providers/:providerId", async (req, res) => {
    const workspaceId = LOCAL_WORKSPACE.id;
    const row = await credential(workspaceId, req.params.providerId);
    const body = updateProviderBodySchema.parse(req.body);
    const entry = LLM_REGISTRY[row.provider as LlmProviderId];
    if (body.apiKey && entry.auth === "none") {
      throw HttpError.validation([
        { path: "apiKey", message: `${entry.label} doesn't use an API key.` },
      ]);
    }
    if (body.baseUrl && entry.kind !== "local") {
      throw HttpError.validation([
        { path: "baseUrl", message: `${entry.label} uses its own address.` },
      ]);
    }
    if (body.apiKey && !deps.keyring) throw HttpError.unavailable(NO_KEK_MESSAGE);
    if (body.label && body.label !== row.label) {
      const clash = await db.providerCredential.findFirst({
        where: { workspaceId, provider: row.provider, label: body.label },
      });
      if (clash)
        throw HttpError.conflict(
          `You already have a ${entry.label} connection called "${body.label}".`,
        );
    }
    const sealed =
      body.apiKey && deps.keyring
        ? sealSecret(body.apiKey, deps.keyring, secretContext(workspaceId, row.id))
        : null;
    const updated = await db.providerCredential.update({
      where: { id: row.id },
      data: {
        ...(body.label ? { label: body.label } : {}),
        ...(body.baseUrl ? { baseUrl: body.baseUrl } : {}),
        ...(sealed ? { ...sealed, keyHint: keyHint(body.apiKey!) } : {}),
        // A new key or address hasn't been tested yet.
        ...(sealed || body.baseUrl
          ? { status: "untested", statusDetail: null, lastTestedAt: null }
          : {}),
      },
    });
    res.json(toView(updated));
  });

  router.delete("/providers/:providerId", async (req, res) => {
    const row = await credential(LOCAL_WORKSPACE.id, req.params.providerId);
    // Stage settings that used it go too (cascade).
    await db.providerCredential.delete({ where: { id: row.id } });
    res.status(204).end();
  });

  router.post("/providers/:providerId/test", async (req, res) => {
    const row = await credential(LOCAL_WORKSPACE.id, req.params.providerId);
    const provider = row.provider as LlmProviderId;
    if (LLM_REGISTRY[provider].kind === "cli") requireHost(req);
    const adapter = adapterFor(row, deps);
    const testedAt = new Date();
    let result: ConnectionResult;
    try {
      const report = await adapter.testConnection(
        AbortSignal.timeout(deps.testTimeoutMs ?? 20_000),
      );
      const models = options(provider, report.models);
      result = {
        status: "connected",
        latencyMs: report.latencyMs,
        ...(report.version ? { version: report.version } : {}),
        models,
        testedAt: testedAt.toISOString(),
      };
    } catch (err) {
      result = { ...failure(err), models: [], testedAt: testedAt.toISOString() };
    }
    const detail =
      result.status === "connected"
        ? CLI_PROVIDERS.some((id) => id === provider)
          ? "Signed in on this computer"
          : connectedDetail(
              result.models.length,
              result.latencyMs ?? 0,
              LLM_REGISTRY[provider].kind,
            )
        : (result.error ?? null);
    await db.providerCredential.update({
      where: { id: row.id },
      data: {
        status: result.status,
        statusDetail: detail,
        lastTestedAt: testedAt,
      },
    });
    res.set("Cache-Control", "no-store").json(result);
  });

  router.get("/workspaces/:workspaceId/local", async (req, res) => {
    workspaceOf(req);
    const [runtimes, weak] = await Promise.all([
      discoverLocal(deps.localUrls, deps.fetch),
      db.modelCapability.findMany({
        where: { tier: "weak", provider: { in: ["ollama", "lmstudio"] } },
        select: { provider: true, model: true },
      }),
    ]);
    for (const runtime of runtimes) {
      for (const model of runtime.models) {
        if (weak.some((c) => c.provider === runtime.provider && c.model === model.id))
          model.tiers = withCapability(model.tiers, "weak");
      }
    }
    res.set("Cache-Control", "no-store").json({ runtimes });
  });

  router.get("/workspaces/:workspaceId/stage-models", async (req, res) => {
    const workspaceId = workspaceOf(req);
    res.set("Cache-Control", "no-store").json(await stageModels(db, workspaceId));
  });

  router.put("/workspaces/:workspaceId/stage-models", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = putStageModelsBodySchema.parse(req.body);
    const ids = [
      ...new Set(Object.values(body.stages).flatMap((links) => links.map((l) => l.providerId))),
    ];
    const rows = await db.providerCredential.findMany({ where: { workspaceId, id: { in: ids } } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const errors: FieldError[] = [];
    for (const [stage, links] of Object.entries(body.stages)) {
      const seen = new Set<string>();
      links.forEach((link, i) => {
        const path = `stages.${stage}.${i}`;
        const row = byId.get(link.providerId);
        if (!row)
          return errors.push({
            path: `${path}.providerId`,
            message: "That provider isn't connected.",
          });
        const provider = row.provider as LlmProviderId;
        if (LLM_REGISTRY[provider].kind === "cli") requireHost(req);
        // A model that isn't on the allowlist can't be selected (F04-T06).
        if (LLM_REGISTRY[provider].kind !== "local" && !isCloudModelAllowed(provider, link.model)) {
          errors.push({
            path: `${path}.model`,
            message: "That model isn't on the supported list.",
          });
        }
        const key = `${link.providerId}/${link.model}`;
        if (seen.has(key)) errors.push({ path, message: "The same model is listed twice." });
        seen.add(key);
        return undefined;
      });
    }
    if (errors.length) throw HttpError.validation(errors, "Some of those models can't be used.");

    const stages = Object.keys(body.stages) as AiStage[];
    await db.$transaction([
      db.stageModelSetting.deleteMany({ where: { workspaceId, stage: { in: stages } } }),
      db.stageModelSetting.createMany({
        data: stages.flatMap((stage) =>
          (body.stages[stage] ?? []).map((link, fallbackOrder) => ({
            workspaceId,
            stage,
            providerCredentialId: link.providerId,
            model: link.model,
            fallbackOrder,
          })),
        ),
      }),
    ]);
    res.json(await stageModels(db, workspaceId));
  });

  router.post("/workspaces/:workspaceId/sample-pitch", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const input = samplePitchBodySchema.parse(req.body);
    const configured = await db.stageModelSetting.findMany({
      where: { workspaceId, stage: "pitches" },
      select: { providerCredential: { select: { provider: true } } },
    });
    const cli = configured.some((row) =>
      CLI_PROVIDERS.some((id) => id === row.providerCredential.provider),
    );
    if (cli) requireHost(req);
    if (!configured.length) throw HttpError.conflict("Choose a model for Pitches first.");
    const jobId = randomUUID();
    await db.job.create({
      data: { id: jobId, queue: "llm", kind: "sample_pitch", requestId: req.requestId },
    });
    try {
      await deps.enqueue({
        kind: "sample_pitch",
        jobId,
        workspaceId,
        input,
        ...(cli ? { allowCli: true as const } : {}),
      });
    } catch {
      await db.job.update({
        where: { id: jobId },
        data: {
          state: "failed",
          finishedAt: new Date(),
          error: { code: "queue", message: "The job queue isn't reachable." },
        },
      });
      throw HttpError.unavailable(
        "The job queue isn't reachable, so the pitch can't start. Check that Redis is running.",
      );
    }
    res.status(202).json({ jobId });
  });

  router.get("/jobs/:jobId", async (req, res) => {
    const parsed = uuid.safeParse(req.params.jobId);
    // Sample jobs belong to the local workspace; M1 scopes jobs through their project.
    const job = parsed.success ? await db.job.findUnique({ where: { id: parsed.data } }) : null;
    if (!job) throw HttpError.notFound("No job with that id.");
    const view: JobView = {
      id: job.id,
      kind: job.kind,
      state: job.state,
      createdAt: job.createdAt.toISOString(),
      startedAt: job.startedAt?.toISOString() ?? null,
      finishedAt: job.finishedAt?.toISOString() ?? null,
      result: job.result ?? null,
      error: (job.error as JobView["error"]) ?? null,
    };
    res.set("Cache-Control", "no-store").json(view);
  });

  return router;
}

async function stageModels(db: Database, workspaceId: string): Promise<StageModels> {
  const rows = await db.stageModelSetting.findMany({
    where: { workspaceId },
    orderBy: [{ stage: "asc" }, { fallbackOrder: "asc" }],
    include: { providerCredential: { select: { provider: true } } },
  });
  const stages = Object.fromEntries(
    AI_STAGES.map((s) => [s, [] as StageModels["stages"][AiStage]]),
  ) as StageModels["stages"];
  for (const row of rows) {
    if (!(AI_STAGES as readonly string[]).includes(row.stage)) continue;
    stages[row.stage as AiStage].push({
      providerId: row.providerCredentialId,
      provider: row.providerCredential.provider as LlmProviderId,
      model: row.model,
    });
  }
  return { stages };
}
