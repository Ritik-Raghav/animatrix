import type { DraftRequest, StudioOverview, QueuedTopic } from "./types";

/**
 * Everything Home needs from the backend. Components never call this directly: they use the
 * hooks in `use-studio.ts`. The sample implementation below is replaced by an API client when
 * the projects API exists (milestone M3).
 */
export type StudioChange =
  | { type: "order"; ids: string[] }
  | { type: "saveTopic"; id?: string; title: string; hook: string }
  | { type: "removeTopic"; id: string }
  | { type: "restoreTopic"; topic: QueuedTopic; position: number }
  | { type: "approve"; id: string; choice?: number }
  | { type: "undo"; id: string };

export interface StudioService {
  update(change: StudioChange): Promise<StudioOverview>;
  getOverview(): Promise<StudioOverview>;
  /** Starts drafting pitches (topic) or splitting a script into lines (script). */
  draft(request: DraftRequest): Promise<{ projectId: string }>;
}

/** Thrown when an action needs an AI provider and none is connected. */
export class ProviderRequiredError extends Error {
  constructor() {
    super("Drafting needs an AI provider. Connect Claude, OpenAI, Gemini or a local model first.");
    this.name = "ProviderRequiredError";
  }
}
