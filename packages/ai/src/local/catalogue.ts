import { AI_STAGES, type AiStage, type ModelTier } from "@animatrix/shared";

/**
 * Local models Animatrix recommends, downloaded through Ollama (F04, M2b). Sizes, context
 * windows and licences are as shown on each model's Ollama library page on CATALOGUE_CHECKED;
 * where a page states no licence, `licence` is null and the app links to the page instead.
 * The capability check after a download replaces these tiers with measured ones.
 */
export const CATALOGUE_CHECKED = "2026-12-15";

export type LocalClass = "small" | "medium" | "large";

export interface CatalogueModel {
  /** The name Ollama pulls, with its tag. */
  id: string;
  label: string;
  paramsB: number;
  /** Mixture-of-experts models: parameters active per token. */
  activeB?: number;
  /** The largest download size the library lists for this tag, to plan disk space safely. */
  downloadGb: number;
  contextK: number;
  licence: string | null;
  class: LocalClass;
  /** Notes worth knowing before downloading, in plain words. */
  notes: string;
}

const DEMANDING: readonly AiStage[] = ["research", "beats", "script", "retention"];

/** Small models fall short everywhere; medium ones on long writing; large ones hold up. */
export function classTiers(cls: LocalClass): Record<AiStage, ModelTier> {
  return Object.fromEntries(
    AI_STAGES.map((stage) => [
      stage,
      cls === "large"
        ? "supported"
        : cls === "medium" && !DEMANDING.includes(stage)
          ? "supported"
          : "weak",
    ]),
  ) as Record<AiStage, ModelTier>;
}

export const LOCAL_CATALOGUE: readonly CatalogueModel[] = [
  {
    id: "granite4.2:3b",
    label: "Granite 4.2 3B",
    paramsB: 3,
    downloadGb: 2.2,
    contextK: 128,
    licence: "Apache 2.0",
    class: "small",
    notes: "IBM's small dense model, with a thinking mode.",
  },
  {
    id: "nemotron-3-nano:4b",
    label: "Nemotron 3 Nano 4B",
    paramsB: 4,
    downloadGb: 2.9,
    contextK: 256,
    licence: "NVIDIA Open Model License",
    class: "small",
    notes: "NVIDIA's small model, with a thinking mode.",
  },
  {
    id: "qwen3.5:4b",
    label: "Qwen 3.5 4B",
    paramsB: 4,
    downloadGb: 4,
    contextK: 256,
    licence: null,
    class: "small",
    notes: "Reads images as well as text; has a thinking mode.",
  },
  {
    id: "granite4.2:8b",
    label: "Granite 4.2 8B",
    paramsB: 8,
    downloadGb: 5.3,
    contextK: 128,
    licence: "Apache 2.0",
    class: "medium",
    notes: "Dense, with a thinking mode.",
  },
  {
    id: "qwen3.5:9b",
    label: "Qwen 3.5 9B",
    paramsB: 9,
    downloadGb: 7.6,
    contextK: 256,
    licence: null,
    class: "medium",
    notes: "Reads images as well as text; has a thinking mode.",
  },
  {
    id: "gemma4:12b",
    label: "Gemma 4 12B",
    paramsB: 12,
    downloadGb: 8,
    contextK: 256,
    licence: null,
    class: "medium",
    notes: "Google's mid-sized model; reads images; configurable thinking.",
  },
  {
    id: "ministral-3:14b",
    label: "Ministral 3 14B",
    paramsB: 14,
    downloadGb: 9.1,
    contextK: 256,
    licence: "Apache 2.0",
    class: "medium",
    notes: "Mistral's model; no thinking mode, so it answers quickly.",
  },
  {
    id: "gpt-oss:20b",
    label: "gpt-oss 20B",
    paramsB: 20,
    activeB: 3.6,
    downloadGb: 14,
    contextK: 128,
    licence: "Apache 2.0",
    class: "large",
    notes: "OpenAI's open model; mixture of experts, so it's quick for its size.",
  },
  {
    id: "gemma4:26b",
    label: "Gemma 4 26B",
    paramsB: 25.2,
    activeB: 3.8,
    downloadGb: 19,
    contextK: 256,
    licence: null,
    class: "large",
    notes: "Mixture of experts with about 4B active, so it's quick for its size.",
  },
  {
    id: "qwen3.8:27b",
    label: "Qwen 3.8 27B",
    paramsB: 27,
    downloadGb: 18,
    contextK: 256,
    licence: null,
    class: "large",
    notes: "Thinking is on by default and can be turned off per request.",
  },
  {
    id: "nemotron-3-nano:30b",
    label: "Nemotron 3 Nano 30B",
    paramsB: 30,
    activeB: 3.5,
    downloadGb: 24,
    contextK: 1024,
    licence: "NVIDIA Open Model License",
    class: "large",
    notes: "Mixture of experts with 3.5B active; a very long context.",
  },
  {
    id: "qwen4:35b-a3b",
    label: "Qwen 4 35B A3B",
    paramsB: 35,
    activeB: 3,
    downloadGb: 37,
    contextK: 1024,
    licence: "Apache 2.0",
    class: "large",
    notes: "The newest Qwen; mixture of experts with 3B active.",
  },
];

export function catalogueModel(id: string): CatalogueModel | undefined {
  return LOCAL_CATALOGUE.find((m) => m.id === id);
}

/** The library page, for the licence and details. */
export const libraryUrl = (id: string) =>
  `https://ollama.com/library/${encodeURIComponent(id.split(":")[0]!)}`;
