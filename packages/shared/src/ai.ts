import { z } from "zod";
import { pitchSetSchema } from "./artefacts";

/*
 * The AI provider API contract (F04): request bodies the API validates and responses the web
 * app parses. Provider and model *data* (the allowlist, prices) lives in `@animatrix/ai`.
 */

export const LLM_PROVIDERS = ["anthropic", "openai", "gemini", "ollama", "lmstudio"] as const;
export type LlmProviderId = (typeof LLM_PROVIDERS)[number];
export const LOCAL_PROVIDERS = ["ollama", "lmstudio"] as const;

/** Pipeline stages that call a language model, in pipeline order. */
export const AI_STAGES = [
  "pitches",
  "research",
  "hooks",
  "beats",
  "script",
  "publish",
  "retention",
] as const;
export type AiStage = (typeof AI_STAGES)[number];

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
      kind: z.enum(["cloud", "local"]),
      auth: z.enum(["apiKey", "none"]),
      setupUrl: z.string(),
      defaultBaseUrl: z.string().nullable(),
      defaultModel: z.string().nullable(),
      models: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          contextWindow: z.number(),
          maxOutput: z.number(),
          price: z.object({ input: z.number(), output: z.number() }),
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
  topic: z.string().trim().min(3, "Describe the topic first.").max(500),
  format: z.enum(["explainer", "short"]).default("explainer"),
});
export type SamplePitchBody = z.infer<typeof samplePitchBodySchema>;

export const fallbackAttemptSchema = z.object({
  provider: providerId,
  model: z.string(),
  error: z.string(),
  code: z.string(),
});

export const samplePitchResultSchema = z.object({
  pitches: pitchSetSchema.shape.pitches,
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

// ─── The llm queue ──────────────────────────────────────────────────────────

export const llmJobDataSchema = z.object({
  kind: z.literal("sample_pitch"),
  /** Same id as the `Job` row and the BullMQ job. */
  jobId: z.uuid(),
  workspaceId: z.uuid(),
  input: samplePitchBodySchema,
});
export type LlmJobData = z.infer<typeof llmJobDataSchema>;
