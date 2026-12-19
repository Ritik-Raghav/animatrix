import type { ProjectsQuery } from "@animatrix/shared";
import type { ProjectsPage, QueuedTopic, StudioOverview } from "./types";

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
  /** One page of the Projects list, filtered and ordered by the backend. */
  getProjects(query: ProjectsQuery): Promise<ProjectsPage>;
}
