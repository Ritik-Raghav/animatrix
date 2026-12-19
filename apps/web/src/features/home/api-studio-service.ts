import {
  pitchesContentSchema,
  projectPageSchema,
  STEPS,
  studioSchema,
  topicItemSchema,
  type ProjectsQuery,
  type ProjectView,
  type Studio,
  type StepView,
} from "@animatrix/shared";
import { z } from "zod";
import { apiGet, apiSend } from "@/lib/api";
import { storage } from "@/lib/storage";
import { browserQueue } from "./sample-studio-service";
import type { StudioService } from "./studio-service";
import { SCENE_TEMPLATES } from "./templates";
import type { Checkpoint, ProjectSummary, ProjectsPage, StudioOverview } from "./types";

const W = "/api/v1/workspaces/current";
const LABEL = Object.fromEntries(STEPS.map((s) => [s.kind, s.label]));
const IMPORTED = "animatrix:queue-imported:v1";

/** What a waiting step asks of the creator, as an instruction. */
function ask(step: StepView): string {
  if (step.kind === "pitches") return "Pick a pitch";
  return `Review the ${LABEL[step.kind]?.toLowerCase() ?? step.kind}`;
}

/** Where a project stands, in one sentence. */
function statusOf(p: ProjectView): Pick<ProjectSummary, "status" | "statusText"> {
  const waiting = p.steps.find((s) => s.state === "awaiting_review");
  if (waiting) return { status: "waiting", statusText: ask(waiting) };
  const busy = p.steps.find((s) => s.state === "running" || s.state === "queued");
  if (busy)
    return { status: "in_progress", statusText: `Writing ${LABEL[busy.kind]?.toLowerCase()}` };
  const failed = p.steps.find((s) => s.state === "failed");
  if (failed) return { status: "waiting", statusText: `${LABEL[failed.kind]} didn't finish` };
  const step = p.steps.find((s) => s.kind === p.currentStep);
  return {
    status: "in_progress",
    statusText: step?.runnable
      ? `${LABEL[p.currentStep]} is next`
      : `${LABEL[p.currentStep]} comes later`,
  };
}

function checkpoints(p: ProjectView): Checkpoint[] {
  return p.steps.flatMap((s): Checkpoint[] => {
    if (s.state !== "awaiting_review" || !s.current) return [];
    const pitches = pitchesContentSchema.safeParse(s.current.content);
    if (s.kind !== "pitches" || !pitches.success) return [];
    return [
      {
        id: s.id,
        projectId: p.id,
        projectTitle: p.title,
        step: s.kind,
        action: ask(s),
        since: s.updatedAt.slice(0, 10),
        version: s.version,
        review: {
          kind: "choices",
          options: pitches.data.pitches.map((x) => ({ title: x.title, artwork: "draft" })),
        },
      },
    ];
  });
}

function summarize(p: ProjectView): ProjectSummary {
  return {
    id: p.id,
    title: p.title,
    step: p.currentStep,
    ...statusOf(p),
    runtime: null,
    artwork: "draft",
    updatedAt: p.updatedAt.slice(0, 10),
  };
}

export function toOverview(studio: Studio): StudioOverview {
  return {
    isSample: false,
    projects: studio.projects.map(summarize),
    checkpoints: studio.projects.flatMap(checkpoints),
    queue: studio.queue.map((t) => ({ id: t.id, title: t.title, hook: t.hook })),
    activity: studio.activity.map((a) => ({
      id: a.id,
      at: a.at.slice(0, 10),
      projectId: a.projectId,
      projectTitle: a.projectTitle,
      decisionId: a.stepId,
      text: a.text,
      kind: a.kind,
    })),
    templates: SCENE_TEMPLATES,
  };
}

const queueReply = z.object({ queue: z.array(topicItemSchema) });

/**
 * Home, Projects and the Topic queue from the projects API (M3a). The last overview is kept
 * so a decision can send back the step's version.
 */
export function apiStudioService(): StudioService {
  let last: Studio | null = null;
  /** Projects seen on Home or the Projects page, so a decision can send back its version. */
  const seen = new Map<string, ProjectView>();
  const remember = (projects: ProjectView[]) => projects.forEach((p) => seen.set(p.id, p));

  async function load(): Promise<StudioOverview> {
    last = await apiGet(`${W}/studio`, studioSchema);
    // The queue used to live in this browser: bring it across once, so nothing is lost.
    if (!last.queue.length && !storage.get(IMPORTED)) {
      storage.set(IMPORTED, "1");
      const topics = browserQueue();
      for (const t of topics)
        await apiSend("POST", `${W}/topic-queue`, queueReply, { title: t.title, hook: t.hook });
      if (topics.length) last = await apiGet(`${W}/studio`, studioSchema);
    }
    remember(last.projects);
    return toOverview(last);
  }

  async function projects(query: ProjectsQuery): Promise<ProjectsPage> {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query) as [string, string | number | undefined][])
      if (v !== undefined && v !== "") params.set(k, String(v));
    const page = await apiGet(`${W}/projects?${params.toString()}`, projectPageSchema);
    remember(page.projects);
    return {
      isSample: false,
      projects: page.projects.map(summarize),
      checkpoints: page.projects.flatMap(checkpoints),
      total: page.total,
      all: page.all,
      months: page.months,
      steps: page.steps,
    };
  }

  function stepOf(stepId: string) {
    for (const p of seen.values()) {
      const s = p.steps.find((x) => x.id === stepId);
      if (s) return { project: p, step: s };
    }
    throw new Error("That decision isn't open any more. Reload the page.");
  }

  return {
    getOverview: load,
    getProjects: projects,
    async update(change) {
      if (change.type === "order")
        await apiSend("PUT", `${W}/topic-queue/order`, queueReply, { ids: change.ids });
      else if (change.type === "saveTopic") {
        const body = { title: change.title, hook: change.hook };
        if (change.id) await apiSend("PATCH", `${W}/topic-queue/${change.id}`, queueReply, body);
        else await apiSend("POST", `${W}/topic-queue`, queueReply, body);
      } else if (change.type === "removeTopic")
        await apiSend("DELETE", `${W}/topic-queue/${change.id}`, queueReply);
      else if (change.type === "restoreTopic")
        await apiSend("POST", `${W}/topic-queue`, queueReply, {
          title: change.topic.title,
          hook: change.topic.hook,
          index: change.position,
        });
      else {
        const { project, step } = stepOf(change.id);
        const path = `${W}/projects/${project.id}/steps/${step.kind}`;
        if (change.type === "approve")
          await apiSend("POST", `${path}/approve`, null, {
            version: step.version,
            ...(change.choice !== undefined ? { choice: change.choice } : {}),
          });
        else await apiSend("POST", `${path}/reopen`, null, { version: step.version });
      }
      return load();
    },
  };
}
