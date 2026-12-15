import {
  STEPS,
  type AiStage,
  type LlmProviderId,
  type ModelTier,
  type ProviderStatus,
  type ProviderView,
  type Registry,
} from "@animatrix/shared";

export const STAGE_LABEL = Object.fromEntries(STEPS.map((s) => [s.kind, s.label])) as Record<
  AiStage,
  string
>;

export const TIER: Record<ModelTier, { label: string; tone: "done" | "neutral" | "waiting" }> = {
  recommended: { label: "Recommended", tone: "done" },
  supported: { label: "Supported", tone: "neutral" },
  weak: { label: "May give weaker results", tone: "waiting" },
};

/** Connection states: green works, amber needs attention, red needs a new key. */
export const STATUS: Record<ProviderStatus, { label: string; dot: string }> = {
  connected: { label: "Connected", dot: "bg-green" },
  untested: { label: "Not tested yet", dot: "bg-text-3" },
  invalid: { label: "Key rejected", dot: "bg-red" },
  unreachable: { label: "Not reachable", dot: "bg-amber" },
  rate_limited: { label: "Rate limited", dot: "bg-amber" },
};

export function providerEntry(registry: Registry, id: LlmProviderId) {
  return registry.providers.find((p) => p.id === id);
}

export function modelLabel(registry: Registry | undefined, provider: LlmProviderId, model: string) {
  const entry = registry && providerEntry(registry, provider);
  return entry?.models.find((m) => m.id === model)?.label ?? model;
}

/** "Claude", or "Claude (Work)" when the creator gave it another name. */
export function connectionName(registry: Registry | undefined, row: ProviderView) {
  const base = registry
    ? (providerEntry(registry, row.provider)?.label ?? row.provider)
    : row.provider;
  return row.label === base ? base : `${base} (${row.label})`;
}

export function formatBytes(bytes: number | undefined) {
  if (!bytes) return null;
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

export function formatParams(paramsB: number | undefined) {
  if (paramsB === undefined) return null;
  return paramsB >= 1
    ? `${Number(paramsB.toFixed(1))}B parameters`
    : `${Math.round(paramsB * 1000)}M parameters`;
}

/** Cost from micro-dollars, precise enough to see a single pitch. */
export function formatCost(micros: number) {
  if (micros === 0) return "Free";
  const dollars = micros / 1e6;
  return dollars < 0.0001
    ? "under $0.0001"
    : `$${dollars.toLocaleString("en-US", { maximumSignificantDigits: 2 })}`;
}

export function formatDuration(ms: number) {
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`;
}

/** What a tier means for the stages a local model is good at, in one sentence. */
export function fitSentence(tiers: Record<AiStage, ModelTier>): string {
  const good = (Object.keys(tiers) as AiStage[]).filter((s) => tiers[s] !== "weak");
  if (good.length === 0) return "This model may give weaker results at every step.";
  if (good.length === Object.keys(tiers).length) return "Suitable for every step.";
  const names = good.map((s) => STAGE_LABEL[s].toLowerCase());
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `Good for ${list}. Less reliable for long scripts.`;
}

/** A full script is about 1,800 words (12 minutes at 150 wpm), roughly 2,400 tokens. */
const SCRIPT_TOKENS = 2_400;
const WORDS_PER_TOKEN = 0.75;

/** "About 18 words a second here. A full script takes about 2 minutes." */
export function speedSentence(tokensPerSec: number | null): string | null {
  if (!tokensPerSec) return null;
  const words = Math.max(1, Math.round(tokensPerSec * WORDS_PER_TOKEN));
  const minutes = Math.max(1, Math.round(SCRIPT_TOKENS / tokensPerSec / 60));
  return `About ${words} ${words === 1 ? "word" : "words"} a second here. A full script takes about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

export function formatGb(gb: number) {
  return `${Number(gb.toFixed(1))} GB`;
}

export function formatMb(mb: number) {
  return formatGb(mb / 1024);
}
