import { directionFields } from "./direction";
import { renderPresetSchema } from "./render";
import { rewriteInputSchema } from "./script";
import { researchInputSchema } from "./research";
import { z } from "zod";
import { STEP_KINDS } from "./pipeline";
import { pitchSchema } from "./artefacts";

/*
 * The AI provider API contract (F04): request bodies the API validates and responses the web
 * app parses. Provider and model *data* (the allowlist, prices) lives in `@animatrix/ai`.
 */

export const CLI_PROVIDERS = ["claudeCode", "codex", "antigravity"] as const;
export type CliProvider = (typeof CLI_PROVIDERS)[number];
export const cliStatusSchema = z.object({
  providers: z.array(
    z.object({ provider: z.enum(CLI_PROVIDERS), ready: z.boolean(), detail: z.string() }),
  ),
});
export const LLM_PROVIDERS = [
  "anthropic",
  "openai",
  "gemini",
  "ollama",
  "lmstudio",
  ...CLI_PROVIDERS,
] as const;
export type LlmProviderId = (typeof LLM_PROVIDERS)[number];
export const LOCAL_PROVIDERS = ["ollama", "lmstudio"] as const;

/** Pipeline stages that call a language model, in pipeline order. */
export const AI_STAGES = [
  "pitches",
  "research",
  "hooks",
  "beats",
  "script",
  "styleframes",
  "scenes",
  "sound",
  "render",
  "publish",
] as const;
export type AiStage = (typeof AI_STAGES)[number];

export const DEMANDING_STAGES: readonly AiStage[] = [
  "research",
  "beats",
  "script",
  "styleframes",
  "scenes",
  "sound",
  "render",
];

/** Existing projects used Script for boards. Only inherit when the entire chain is unset. */
export async function readStageChain<T>(stage: AiStage, read: (key: AiStage) => Promise<T[]>) {
  const links = await read(stage);
  return stage === "styleframes" && !links.length ? read("script") : links;
}

export const MODEL_TIERS = ["recommended", "supported", "weak"] as const;
export type ModelTier = (typeof MODEL_TIERS)[number];

export const PROVIDER_STATUSES = [
  "untested",
  "connected",
  "invalid",
  "unreachable",
  "rate_limited",
] as const;
export type ProviderStatus = (typeof PROVIDER_STATUSES)[number];

/** Most models a stage can list: a primary and two fallbacks. */
export const MAX_STAGE_CHAIN = 3;

const providerId = z.enum(LLM_PROVIDERS);
const stageTiers = z.record(z.enum(AI_STAGES), z.enum(MODEL_TIERS));
const httpUrl = z.url({ protocol: /^https?$/ }).max(300);

// ─── Registry ───────────────────────────────────────────────────────────────

export const registrySchema = z.object({
  pricesChecked: z.string(),
  stages: z.array(z.enum(AI_STAGES)),
  localMinParamsB: z.number(),
  providers: z.array(
    z.object({
      id: providerId,
      label: z.string(),
      kind: z.enum(["cloud", "local", "cli"]),
      auth: z.enum(["apiKey", "none"]),
      setupUrl: z.string(),
      defaultBaseUrl: z.string().nullable(),
      defaultModel: z.string().nullable(),
      models: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          contextWindow: z.number().nullable(),
          maxOutput: z.number().nullable(),
          price: z.object({ input: z.number(), output: z.number() }).nullable(),
          tiers: stageTiers,
        }),
      ),
    }),
  ),
});
export type Registry = z.infer<typeof registrySchema>;

// ─── Connected providers ────────────────────────────────────────────────────

export const providerViewSchema = z.object({
  id: z.uuid(),
  provider: providerId,
  label: z.string(),
  /** Last four characters of the key; the key itself is never returned (F04-T05). */
  keyHint: z.string().nullable(),
  baseUrl: z.string().nullable(),
  status: z.enum(PROVIDER_STATUSES),
  statusDetail: z.string().nullable(),
  lastTestedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ProviderView = z.infer<typeof providerViewSchema>;

const label = z
  .string()
  .trim()
  .min(1, "Give it a name.")
  .max(40, "Keep the name under 40 characters.");
const apiKey = z
  .string()
  .trim()
  .min(8, "That key looks too short.")
  .max(400, "That key looks too long.")
  .regex(/^\S+$/, "A key has no spaces.");

export const createProviderBodySchema = z.object({
  provider: providerId,
  label: label.optional(),
  apiKey: apiKey.optional(),
  baseUrl: httpUrl.optional(),
});
export type CreateProviderBody = z.infer<typeof createProviderBodySchema>;

export const updateProviderBodySchema = z
  .object({ label: label.optional(), apiKey: apiKey.optional(), baseUrl: httpUrl.optional() })
  .refine((b) => Object.keys(b).length > 0, "Nothing to change.");
export type UpdateProviderBody = z.infer<typeof updateProviderBodySchema>;

export const modelOptionSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  paramsB: z.number().optional(),
  quantization: z.string().optional(),
  sizeBytes: z.number().optional(),
  contextLength: z.number().optional(),
  tiers: stageTiers,
});
export type ModelOption = z.infer<typeof modelOptionSchema>;

export const connectionResultSchema = z.object({
  status: z.enum(PROVIDER_STATUSES),
  latencyMs: z.number().optional(),
  version: z.string().optional(),
  models: z.array(modelOptionSchema),
  error: z.string().optional(),
  hint: z.string().optional(),
  testedAt: z.iso.datetime(),
});
export type ConnectionResult = z.infer<typeof connectionResultSchema>;

// ─── Local runtimes ─────────────────────────────────────────────────────────

export const localRuntimeSchema = z.object({
  provider: z.enum(LOCAL_PROVIDERS),
  baseUrl: z.string(),
  reachable: z.boolean(),
  version: z.string().optional(),
  latencyMs: z.number().optional(),
  models: z.array(modelOptionSchema),
  error: z.string().optional(),
  hint: z.string().optional(),
});
export type LocalRuntime = z.infer<typeof localRuntimeSchema>;
export const localRuntimesSchema = z.object({ runtimes: z.array(localRuntimeSchema) });

// ─── Model per stage ────────────────────────────────────────────────────────

export const stageLinkSchema = z.object({
  providerId: z.uuid(),
  provider: providerId,
  model: z.string(),
});
export type StageLink = z.infer<typeof stageLinkSchema>;

export const stageModelsSchema = z.object({
  stages: z.record(z.enum(AI_STAGES), z.array(stageLinkSchema)),
});
export type StageModels = z.infer<typeof stageModelsSchema>;

export const putStageModelsBodySchema = z.object({
  stages: z.partialRecord(
    z.enum(AI_STAGES),
    z
      .array(z.object({ providerId: z.uuid(), model: z.string().trim().min(1).max(200) }))
      .max(
        MAX_STAGE_CHAIN,
        `A stage can have a primary model and up to ${MAX_STAGE_CHAIN - 1} fallbacks.`,
      ),
  ),
});
export type PutStageModelsBody = z.infer<typeof putStageModelsBodySchema>;

// ─── Sample pitch (the end-to-end check for M2a) ────────────────────────────

export const samplePitchBodySchema = z.object({
  count: z.literal([1, 3]).optional(),
  topic: z.string().trim().min(3, "Describe the topic first.").max(500),
  format: z.enum(["explainer", "short"]).default("explainer"),
  ...directionFields,
});
export type SamplePitchBody = z.infer<typeof samplePitchBodySchema>;

export const fallbackAttemptSchema = z.object({
  provider: providerId,
  model: z.string(),
  error: z.string(),
  code: z.string(),
});

export const samplePitchResultSchema = z.object({
  pitches: z.array(pitchSchema),
  provider: providerId,
  /** The model that answered, which differs from `requestedModel` after a fallback. */
  model: z.string(),
  requestedModel: z.string(),
  attempts: z.array(fallbackAttemptSchema),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }),
  costMicros: z.number(),
  durationMs: z.number(),
  repaired: z.boolean(),
  promptVersion: z.string(),
  warnings: z.array(z.string()),
});
export type SamplePitchResult = z.infer<typeof samplePitchResultSchema>;

export const JOB_STATES = ["queued", "running", "succeeded", "failed", "cancelled"] as const;

export const jobErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  hint: z.string().optional(),
  attempts: z.array(fallbackAttemptSchema).optional(),
});
export type JobError = z.infer<typeof jobErrorSchema>;

export const jobViewSchema = z.object({
  id: z.string(),
  kind: z.string(),
  state: z.enum(JOB_STATES),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  result: z.unknown().nullable(),
  error: jobErrorSchema.nullable(),
});
export type JobView = z.infer<typeof jobViewSchema>;

export const workspaceViewSchema = z.object({ id: z.uuid(), name: z.string() });
export type WorkspaceView = z.infer<typeof workspaceViewSchema>;

// ─── Local model setup (M2b) ────────────────────────────────────────────────

export const gpuSchema = z.object({
  vendor: z.enum(["nvidia", "amd", "apple", "manual"]),
  name: z.string(),
  vramMb: z.number(),
  unified: z.boolean(),
});

export const hardwareViewSchema = z.object({
  gpu: gpuSchema.nullable(),
  ramMb: z.number(),
  freeDiskMb: z.number().nullable(),
  /** detected: read from the machine; manual: chosen by the creator; none: couldn't be read. */
  source: z.enum(["detected", "manual", "none"]),
});
export type HardwareView = z.infer<typeof hardwareViewSchema>;

export const putHardwareBodySchema = z.union([
  z.object({
    vramGb: z.number().min(0).max(512),
    unified: z.boolean().default(false),
  }),
  z.object({ clear: z.literal(true) }),
]);
export type PutHardwareBody = z.infer<typeof putHardwareBodySchema>;

export const capabilityViewSchema = z.object({
  provider: z.enum(LOCAL_PROVIDERS),
  model: z.string(),
  jsonPasses: z.number(),
  jsonTries: z.number(),
  contextOk: z.boolean(),
  tokensPerSec: z.number().nullable(),
  verdict: z.enum(["ok", "weak"]),
  checkedAt: z.iso.datetime(),
});
export type CapabilityView = z.infer<typeof capabilityViewSchema>;

/** A download or check job's live state, kept in the job's result while it runs. */
export const localJobProgressSchema = z.object({
  provider: z.enum(LOCAL_PROVIDERS).default("ollama"),
  model: z.string(),
  phase: z.enum(["queued", "downloading", "checking", "done", "cancelled"]),
  status: z.string().default(""),
  completed: z.number().default(0),
  total: z.number().default(0),
  capability: capabilityViewSchema.nullable().default(null),
  /** When the download finished but the check couldn't run. */
  checkError: z.string().optional(),
});
export type LocalJobProgress = z.infer<typeof localJobProgressSchema>;

export const localModelViewSchema = z.object({
  id: z.string(),
  label: z.string(),
  paramsB: z.number(),
  activeB: z.number().optional(),
  downloadGb: z.number(),
  contextK: z.number(),
  licence: z.string().nullable(),
  libraryUrl: z.string(),
  notes: z.string(),
  needGb: z.number(),
  fit: z.enum(["well", "slow", "too_large"]),
  tiers: stageTiers,
  installed: z.boolean(),
  capability: capabilityViewSchema.nullable(),
  /** The running download or check, if any. */
  job: z.object({ id: z.string(), kind: z.string(), progress: localJobProgressSchema }).nullable(),
});
export type LocalModelView = z.infer<typeof localModelViewSchema>;

export const localSetupSchema = z.object({
  hardware: hardwareViewSchema,
  ollama: z.object({
    reachable: z.boolean(),
    baseUrl: z.string(),
    version: z.string().optional(),
    hint: z.string().optional(),
  }),
  catalogueChecked: z.string(),
  models: z.array(localModelViewSchema),
  /** Check results for every installed local model, recommended or not. */
  capabilities: z.array(capabilityViewSchema),
  /** Checks outside the Ollama catalogue, including all LM Studio checks. */
  checks: z.array(
    z.object({
      id: z.string(),
      provider: z.enum(LOCAL_PROVIDERS),
      progress: localJobProgressSchema,
    }),
  ),
});
export type LocalSetup = z.infer<typeof localSetupSchema>;

export const startDownloadBodySchema = z.object({ model: z.string().trim().min(1).max(200) });
/** Deleting a downloaded Ollama model. `release` confirms removing it from the steps that use it. */
export const deleteLocalModelQuerySchema = z.object({
  model: z.string().trim().min(1).max(200),
  release: z.enum(["1"]).optional(),
});
export const deletedLocalModelSchema = z.object({
  /** What Ollama listed the model at; shared layers can make the real saving a little less. */
  freedBytes: z.number().int().nonnegative(),
  /** Steps it was removed from. */
  released: z.array(z.enum(AI_STAGES)),
});
export type DeletedLocalModel = z.infer<typeof deletedLocalModelSchema>;
export const startCheckBodySchema = z.object({
  provider: z.enum(LOCAL_PROVIDERS),
  model: z.string().trim().min(1).max(200),
});

// ─── The llm queue ──────────────────────────────────────────────────────────

const jobIds = { jobId: z.uuid(), workspaceId: z.uuid() };

export const llmJobDataSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("script_rewrite"),
    ...jobIds,
    input: rewriteInputSchema,
    allowCli: z.literal(true).optional(),
  }),
  /** Same id as the `Job` row and the BullMQ job. */
  z.object({
    kind: z.literal("sample_pitch"),
    ...jobIds,
    input: samplePitchBodySchema,
    allowCli: z.literal(true).optional(),
  }),
  z.object({ kind: z.literal("pull_model"), ...jobIds, model: z.string() }),
  z.object({
    kind: z.literal("check_model"),
    ...jobIds,
    provider: z.enum(LOCAL_PROVIDERS),
    model: z.string(),
  }),
  /** Animation on its own: write the scenes and a preview, or render them in full. */
  z.object({
    kind: z.literal("clip_generate"),
    ...jobIds,
    clipId: z.uuid(),
    note: z.string().max(2000).optional(),
    allowCli: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal("clip_render"),
    ...jobIds,
    clipId: z.uuid(),
    quality: z.enum(["1080p", "4k"]),
  }),
  /** A pipeline step inside a project (M3). */
  z.object({
    kind: z.literal("step_run"),
    preset: renderPresetSchema.optional(),
    research: researchInputSchema.optional(),
    ...jobIds,
    projectId: z.uuid(),
    stepId: z.uuid(),
    step: z.enum(STEP_KINDS),
    /** The creator's note when they asked for changes. */
    note: z.string().max(1000).optional(),
    count: z.number().int().min(1).max(10).optional(),
    allowCli: z.literal(true).optional(),
  }),
]);
export type LlmJobData = z.infer<typeof llmJobDataSchema>;
