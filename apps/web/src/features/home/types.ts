import type { StepKind } from "@animatrix/shared";

/** Which illustration a frame shows. Real artwork comes from renders once projects are connected. */
export type ArtworkId =
  "tunnel" | "middle" | "light" | "present" | "sun" | "moon" | "cold" | "atoms" | "draft";

export type ProjectStatus = "in_progress" | "waiting" | "ready" | "published";

export interface ProjectSummary {
  id: string;
  title: string;
  /** The step the project is on now. */
  step: StepKind;
  status: ProjectStatus;
  /** One sentence on where it stands, in the user's terms. */
  statusText: string;
  /** Final runtime as m:ss, once the narration is locked. */
  runtime: string | null;
  artwork: ArtworkId;
  updatedAt: string;
}

export interface Checkpoint {
  id: string;
  projectId: string;
  projectTitle: string;
  step: StepKind;
  /** What the user needs to do, as an instruction. */
  action: string;
  since: string;
  /** The step's version, sent back with the decision (projects API only). */
  version?: number;
  review:
    | { kind: "choices"; options: { title: string; artwork: ArtworkId }[] }
    | { kind: "scripts"; lines: string[] }
    | { kind: "cues"; cues: { time: string; direction: string }[] };
}

export interface QueuedTopic {
  id: string;
  title: string;
  /** Optional opening line. */
  hook: string;
  artwork?: ArtworkId;
}

export interface ActivityEvent {
  id: string;
  at: string;
  projectId: string;
  decisionId?: string;
  projectTitle: string;
  text: string;
  kind: "approved" | "locked" | "delivered" | "rendered";
}

export interface SceneTemplate {
  id: "zoom" | "counter" | "globe" | "walk" | "compare" | "diagram";
  name: string;
  description: string;
}

export interface StudioOverview {
  /** True while this comes from sample data rather than the projects API. */
  isSample: boolean;
  projects: ProjectSummary[];
  checkpoints: Checkpoint[];
  queue: QueuedTopic[];
  activity: ActivityEvent[];
  templates: SceneTemplate[];
}

export type ComposerMode = "topic" | "script";
export type VideoFormat = "explainer" | "short";

/** One page of the Projects list, with what the filter menus offer. */
export interface ProjectsPage {
  isSample: boolean;
  projects: ProjectSummary[];
  checkpoints: Checkpoint[];
  /** Projects matching the filters, across all pages. */
  total: number;
  /** Every project, whatever the filters. */
  all: number;
  months: string[];
  steps: StepKind[];
}
