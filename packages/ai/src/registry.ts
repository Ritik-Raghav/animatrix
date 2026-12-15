import { AI_STAGES, type AiStage, type ModelTier, type StepKind } from "@animatrix/shared";
import { catalogueModel, classTiers } from "./local/catalogue";
import type { LlmProviderId, Usage } from "./types";

/**
 * The allowlist (ARCHITECTURE.md section 7.2). The only place a provider or cloud model is
 * declared: a model that isn't here can't be selected. Prices are US dollars per million
 * tokens from each provider's pricing page, checked on PRICES_CHECKED.
 */
export const PRICES_CHECKED = "2026-12-15";

export { AI_STAGES, type AiStage, type ModelTier };
/** Every AI stage is a pipeline step. */
export const AI_STAGE_STEPS: readonly StepKind[] = AI_STAGES;

export type StageTiers = Record<AiStage, ModelTier>;

/** Stages that need long, careful writing; small models fall short here first. */
const DEMANDING: readonly AiStage[] = ["research", "beats", "script", "retention"];

function tiers(light: ModelTier, demanding: ModelTier): StageTiers {
  return Object.fromEntries(
    AI_STAGES.map((stage) => [stage, DEMANDING.includes(stage) ? demanding : light]),
  ) as StageTiers;
}

/** How a model's class maps to a tier per stage. */
export const CLASS_TIERS = {
  frontier: tiers("recommended", "recommended"),
  balanced: tiers("recommended", "recommended"),
  fast: tiers("recommended", "supported"),
  lite: tiers("supported", "weak"),
} as const;

export interface Price {
  input: number;
  output: number;
}

export interface CloudModel {
  label: string;
  class: keyof typeof CLASS_TIERS;
  contextWindow: number;
  maxOutput: number;
  price: Price;
  /** A higher rate once the prompt passes `above` input tokens. */
  longPrompt?: Price & { above: number };
  /** False when the provider fixes sampling, so temperature is never sent. */
  sampling: boolean;
  /** Anthropic models that accept the server-side refusal fallback. */
  serverFallback?: boolean;
}

export interface ProviderEntry {
  id: LlmProviderId;
  label: string;
  kind: "cloud" | "local" | "cli";
  auth: "apiKey" | "none";
  /** Where to get a key, or how to install the runtime. */
  setupUrl: string;
  defaultBaseUrl?: string;
  defaultModel?: string;
  /** CLI aliases have plan-dependent limits and no API prices. */
  models: Record<string, CloudModel | ReturnType<typeof cliModel>>;
}

function cliModel(label: string, tier: CloudModel["class"]) {
  return { label, class: tier, price: null, contextWindow: null, maxOutput: null };
}

const MILLION = 1_000_000;

export const LLM_REGISTRY: Record<LlmProviderId, ProviderEntry> = {
  anthropic: {
    id: "anthropic",
    label: "Claude",
    kind: "cloud",
    auth: "apiKey",
    setupUrl: "https://platform.claude.com/settings/keys",
    defaultModel: "claude-opus-5-5",
    models: {
      "claude-fable-5-2": {
        label: "Claude Fable 5.2",
        class: "frontier",
        contextWindow: MILLION,
        maxOutput: 128_000,
        price: { input: 8, output: 40 },
        sampling: false,
        serverFallback: true,
      },
      "claude-opus-5-5": {
        label: "Claude Opus 5.5",
        class: "frontier",
        contextWindow: MILLION,
        maxOutput: 128_000,
        price: { input: 4, output: 20 },
        sampling: false,
        serverFallback: true,
      },
      "claude-sonnet-5-5": {
        label: "Claude Sonnet 5.5",
        class: "balanced",
        contextWindow: MILLION,
        maxOutput: 128_000,
        price: { input: 2, output: 10 },
        sampling: false,
        serverFallback: true,
      },
      "claude-haiku-5-5": {
        label: "Claude Haiku 5.5",
        class: "fast",
        contextWindow: MILLION,
        maxOutput: 128_000,
        price: { input: 0.1, output: 0.5 },
        longPrompt: { above: 100_000, input: 0.5, output: 2.5 },
        sampling: false,
      },
    },
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    kind: "cloud",
    auth: "apiKey",
    setupUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-6.3-astra",
    models: {
      "gpt-6.3-astra": {
        label: "GPT-6.3 Astra",
        class: "frontier",
        contextWindow: 1_050_000,
        maxOutput: 128_000,
        price: { input: 8, output: 40 },
        sampling: false,
      },
      "gpt-6.2-sol": {
        label: "GPT-6.2 Sol",
        class: "balanced",
        contextWindow: 1_050_000,
        maxOutput: 128_000,
        price: { input: 2, output: 10 },
        sampling: false,
      },
      "gpt-6.1-terra": {
        label: "GPT-6.1 Terra",
        class: "fast",
        contextWindow: 1_050_000,
        maxOutput: 128_000,
        price: { input: 1, output: 5 },
        sampling: false,
      },
      "gpt-6-luna": {
        label: "GPT-6 Luna",
        class: "lite",
        contextWindow: 1_050_000,
        maxOutput: 128_000,
        price: { input: 0.1, output: 0.5 },
        sampling: false,
      },
    },
  },
  gemini: {
    id: "gemini",
    label: "Gemini",
    kind: "cloud",
    auth: "apiKey",
    setupUrl: "https://aistudio.google.com/apikey",
    defaultModel: "gemini-4-carbon",
    models: {
      "gemini-4-carbon": {
        label: "Gemini 4 Carbon",
        class: "frontier",
        contextWindow: MILLION,
        maxOutput: 64_000,
        price: { input: 4, output: 20 },
        sampling: true,
      },
      "gemini-4-neon": {
        label: "Gemini 4 Neon",
        class: "balanced",
        contextWindow: MILLION,
        maxOutput: 64_000,
        price: { input: 3, output: 15 },
        sampling: true,
      },
      "gemini-4-hydrogen": {
        label: "Gemini 4 Hydrogen",
        class: "fast",
        contextWindow: MILLION,
        maxOutput: 64_000,
        price: { input: 1.5, output: 7.5 },
        sampling: true,
      },
    },
  },
  ollama: {
    id: "ollama",
    label: "Ollama",
    kind: "local",
    auth: "none",
    setupUrl: "https://ollama.com/download",
    defaultBaseUrl: "http://localhost:11434",
    models: {},
  },
  lmstudio: {
    id: "lmstudio",
    label: "LM Studio",
    kind: "local",
    auth: "none",
    setupUrl: "https://lmstudio.ai/download",
    defaultBaseUrl: "http://localhost:1234",
    models: {},
  },
  claudeCode: {
    id: "claudeCode",
    label: "Claude Code (local)",
    kind: "cli",
    auth: "none",
    setupUrl: "https://code.claude.com/docs/en/setup",
    defaultModel: "sonnet",
    models: {
      sonnet: cliModel("Claude Sonnet", "balanced"),
      opus: cliModel("Claude Opus", "frontier"),
      haiku: cliModel("Claude Haiku", "fast"),
    },
  },
  codex: {
    id: "codex",
    label: "Codex (local)",
    kind: "cli",
    auth: "none",
    setupUrl: "https://developers.openai.com/codex/cli/",
    defaultModel: "default",
    models: {
      default: cliModel("Codex default", "balanced"),
      "gpt-6.2-sol": cliModel("GPT-6.2 Sol", "frontier"),
      "gpt-6.1-terra": cliModel("GPT-6.1 Terra", "balanced"),
    },
  },
  antigravity: {
    id: "antigravity",
    label: "Google Antigravity (local)",
    kind: "cli",
    auth: "none",
    setupUrl: "https://antigravity.google/docs/install/?tab=cli",
    defaultModel: "gemini-4-hydrogen-medium",
    models: {
      "gemini-4-hydrogen-medium": cliModel("Gemini 4 Hydrogen", "balanced"),
      default: cliModel("Antigravity default", "balanced"),
    },
  },
};

/** Local models below this size are marked "may give weaker results" everywhere. */
export const LOCAL_MIN_PARAMS_B = 7;

export function isCloudModelAllowed(provider: LlmProviderId, model: string): boolean {
  return Object.hasOwn(LLM_REGISTRY[provider].models, model);
}

export function cloudModel(provider: LlmProviderId, model: string): CloudModel | undefined {
  const entry = isCloudModelAllowed(provider, model)
    ? LLM_REGISTRY[provider].models[model]
    : undefined;
  return entry?.price ? entry : undefined;
}

/**
 * A local model's tier per stage: from the catalogue when it's a recommended model, otherwise
 * from its size. Unknown sizes are treated like a mid-sized model. A failed capability check
 * overrides both (`withCapability`).
 */
export function localTiers(paramsB: number | undefined, id?: string): StageTiers {
  const listed = id ? catalogueModel(id) : undefined;
  if (listed) return classTiers(listed.class);
  if (paramsB !== undefined && paramsB < LOCAL_MIN_PARAMS_B) return tiers("weak", "weak");
  if (paramsB !== undefined && paramsB >= 20) return tiers("supported", "supported");
  return tiers("supported", "weak");
}

/** A model that failed its capability check may give weaker results at every step. */
export function withCapability(base: StageTiers, verdict: "ok" | "weak" | undefined): StageTiers {
  return verdict === "weak" ? tiers("weak", "weak") : base;
}

export function modelTiers(
  provider: LlmProviderId,
  model: string,
  paramsB?: number,
): StageTiers | undefined {
  if (LLM_REGISTRY[provider].kind === "local") return localTiers(paramsB, model);
  if (!isCloudModelAllowed(provider, model)) return undefined;
  return CLASS_TIERS[LLM_REGISTRY[provider].models[model]!.class];
}

/** Parses Ollama's and LM Studio's size labels ("8.0B", "70B", "500M", "8x7B"). */
export function parseParams(label: string | null | undefined): number | undefined {
  const match = label?.trim().match(/^(?:(\d+)x)?(\d+(?:\.\d+)?)\s*([BM])$/i);
  if (!match) return undefined;
  const experts = match[1] ? Number(match[1]) : 1;
  const value = Number(match[2]) * experts;
  return match[3]!.toUpperCase() === "M" ? value / 1000 : value;
}

/**
 * Cost of one request in millionths of a US dollar (F04-T10). A price per million tokens is
 * exactly the cost per token in micro-dollars. Local models cost nothing.
 */
export function costMicros(provider: LlmProviderId, model: string, usage: Usage): number {
  const entry = cloudModel(provider, model);
  if (!entry) return 0;
  const price =
    entry.longPrompt && usage.inputTokens > entry.longPrompt.above ? entry.longPrompt : entry.price;
  return Math.round(usage.inputTokens * price.input + usage.outputTokens * price.output);
}

/** The registry as the API serves it to the browser (no functions, no secrets). */
export function publicRegistry() {
  return {
    pricesChecked: PRICES_CHECKED,
    stages: AI_STAGES,
    localMinParamsB: LOCAL_MIN_PARAMS_B,
    providers: Object.values(LLM_REGISTRY).map((p) => ({
      id: p.id,
      label: p.label,
      kind: p.kind,
      auth: p.auth,
      setupUrl: p.setupUrl,
      defaultBaseUrl: p.defaultBaseUrl ?? null,
      defaultModel: p.defaultModel ?? null,
      models: Object.entries(p.models).map(([id, m]) => ({
        id,
        label: m.label,
        contextWindow: m.contextWindow,
        maxOutput: m.maxOutput,
        price: m.price,
        tiers: CLASS_TIERS[m.class],
      })),
    })),
  };
}
export type PublicRegistry = ReturnType<typeof publicRegistry>;
