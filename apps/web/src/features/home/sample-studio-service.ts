import { projectsQuerySchema, STEPS, type ProjectsQuery } from "@animatrix/shared";
import { z } from "zod";
import { storage } from "@/lib/storage";
import type { ActivityEvent, ProjectsPage, StudioOverview } from "./types";
import type { StudioService } from "./studio-service";
import { SCENE_TEMPLATES } from "./templates";

/**
 * SAMPLE DATA. These are real videos and topics as of 4 December 2026, taken from
 * the video-studio status files, so the screen can be designed with real content. Browser-local edits are separate from this fixture; it is replaced by the projects API in milestone M3.
 */
/** Video 4 is in production; the queue starts at video 5. */
export const FIRST_QUEUED_VIDEO = 5;

export const SAMPLE_OVERVIEW: StudioOverview = {
  isSample: true,
  projects: [
    {
      id: "never-seen-the-present",
      title: "You've Never Seen the Present",
      step: "sound",
      status: "waiting",
      statusText: "Sound cues ready for review",
      runtime: "11:01",
      artwork: "present",
      updatedAt: "2026-12-04",
    },
    {
      id: "light-never-ages",
      title: "Light Never Ages",
      step: "publish",
      status: "waiting",
      statusText: "Publishing kit ready: pick a title and thumbnail",
      runtime: null,
      artwork: "light",
      updatedAt: "2026-12-03",
    },
    {
      id: "middle-of-everything",
      title: "The Middle of Everything",
      step: "publish",
      status: "ready",
      statusText: "4K final approved, ready to upload",
      runtime: null,
      artwork: "middle",
      updatedAt: "2026-11-30",
    },
    {
      id: "38-minute-tunnel",
      title: "The 38-Minute Tunnel",
      step: "publish",
      status: "published",
      statusText: "Published on YouTube",
      runtime: "10:46",
      artwork: "tunnel",
      updatedAt: "2026-11-28",
    },
  ],
  checkpoints: [
    {
      id: "c1",
      review: {
        kind: "choices",
        options: [
          { title: "Light Never Ages", artwork: "light" },
          { title: "How Far Can Light Travel in a Lifetime?", artwork: "present" },
        ],
      },
      projectId: "light-never-ages",
      projectTitle: "Light Never Ages",
      step: "publish",
      action: "Pick a title and a thumbnail",
      since: "2026-12-03",
    },
    {
      id: "c2",
      review: {
        kind: "scripts",
        lines: [
          "A beam of sunlight leaves the Sun. Eight minutes later it reaches your face. That delay is why we see the Sun as it was.",
          "You can race a beam of light. Even if you get close to its speed, you still measure light moving at the same speed.",
          "Can you see the past? Look up tonight. The light reaching you from the stars began its trip years ago.",
        ],
      },
      projectId: "light-never-ages",
      projectTitle: "Light Never Ages",
      step: "publish",
      action: "Approve the three Shorts scripts",
      since: "2026-12-03",
    },
    {
      id: "c3",
      review: {
        kind: "cues",
        cues: [
          { time: "00:00", direction: "Open with a clock tick under the first line." },
          { time: "04:12", direction: "Fade the score beneath the light delay example." },
          { time: "10:54", direction: "Let the final tick ring out into silence." },
        ],
      },
      projectId: "never-seen-the-present",
      projectTitle: "You've Never Seen the Present",
      step: "sound",
      action: "Review the sound cues",
      since: "2026-12-04",
    },
  ],
  queue: [
    {
      id: "sun-shouldnt-shine",
      title: "The Sun Shouldn't Be Shining",
      hook: "By the rules of ordinary physics, the Sun shouldn't be shining.",
      artwork: "sun",
    },
    {
      id: "moon-stealing-days",
      title: "The Moon Is Stealing Our Days",
      hook: "When dinosaurs walked the Earth, a year had three hundred and seventy-two days.",
      artwork: "moon",
    },
    {
      id: "absolute-zero",
      title: "Down to Absolute Zero",
      hook: "The coldest thing ever measured is on Earth: seventy billion times colder than deep space.",
      artwork: "cold",
    },
    {
      id: "older-than-the-sun",
      title: "You Are 13.8 Billion Years Old",
      hook: "Most of the atoms in your body are almost as old as the universe.",
      artwork: "atoms",
    },
  ],
  activity: [
    {
      id: "a1",
      projectId: "never-seen-the-present",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Sound cue sheet delivered",
      kind: "delivered",
    },
    {
      id: "a2",
      projectId: "never-seen-the-present",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Animation batch 3 approved",
      kind: "approved",
    },
    {
      id: "a3",
      projectId: "never-seen-the-present",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Narration locked: 97 lines, 9:56",
      kind: "locked",
    },
    {
      id: "a4",
      projectId: "light-never-ages",
      at: "2026-12-03",
      projectTitle: "Light Never Ages",
      text: "Publishing kit delivered",
      kind: "delivered",
    },
    {
      id: "a5",
      projectId: "never-seen-the-present",
      at: "2026-12-03",
      projectTitle: "You've Never Seen the Present",
      text: "Script version 2 locked",
      kind: "locked",
    },
    {
      id: "a6",
      projectId: "middle-of-everything",
      at: "2026-11-30",
      projectTitle: "The Middle of Everything",
      text: "4K final rendered and approved",
      kind: "rendered",
    },
  ],
  templates: SCENE_TEMPLATES,
};

const key = "animatrix:sample-studio:v1";
const topicSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1),
  hook: z.string().trim(),
});
const editsSchema = z.object({
  // Older browser saves only recorded the order of the four example topics.
  order: z.array(z.string()).default([]),
  topics: z.array(topicSchema).optional(),
  decisions: z.array(
    z.object({
      id: z.string(),
      at: z.iso.date(),
      choice: z.number().int().nonnegative().optional(),
    }),
  ),
});
type Edits = z.infer<typeof editsSchema>;

function readEdits(): Edits {
  const fallback = { order: [], decisions: [] };
  try {
    return editsSchema.parse(JSON.parse(storage.get(key) ?? "null"));
  } catch {
    return fallback;
  }
}

/** The queue as this browser last saved it (or the starting list), for the one-time import. */
export function browserQueue() {
  return storedTopics(readEdits());
}

function storedTopics({ topics, order }: Edits) {
  if (topics) return topics;
  const sample = SAMPLE_OVERVIEW;
  const rank = new Map(order.map((id, index) => [id, index]));
  return sample.queue.toSorted(
    (a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length),
  );
}
function overview(edits: Edits): StudioOverview {
  const { decisions } = edits;
  const sample = SAMPLE_OVERVIEW;
  const queue = storedTopics(edits).map((topic) => {
    const artwork = sample.queue.find((item) => item.id === topic.id)?.artwork;
    return artwork ? { ...topic, artwork } : topic;
  });
  const activity: ActivityEvent[] = [];
  const projects = sample.projects.map((p) => ({ ...p }));
  // Replay newest first so activity and the last update reflect the order of decisions.
  for (const decision of decisions) {
    const c = sample.checkpoints.find((c) => c.id === decision.id);
    const project = projects.find((p) => p.id === c?.projectId);
    if (!c || !project) continue;
    const option =
      c.review.kind === "choices" ? c.review.options[decision.choice ?? -1] : undefined;
    if (option) {
      project.title = option.title;
      project.artwork = option.artwork;
    }
    if (!activity.some((a) => a.projectId === project.id)) project.updatedAt = decision.at;
    activity.push({
      id: "decision-" + c.id,
      decisionId: c.id,
      at: decision.at,
      projectId: project.id,
      projectTitle: project.title,
      kind: "approved",
      text: option
        ? "Title and thumbnail selected"
        : c.step === "sound"
          ? "Sound cues approved"
          : "Shorts scripts approved",
    });
  }
  const checkpoints = sample.checkpoints
    .filter((c) => !decisions.some((d) => d.id === c.id))
    .map((c) => ({
      ...c,
      projectTitle: projects.find((p) => p.id === c.projectId)?.title ?? c.projectTitle,
    }));
  for (const project of projects) {
    if (!activity.some((a) => a.projectId === project.id)) continue;
    const remaining = checkpoints.find((c) => c.projectId === project.id);
    if (remaining) project.statusText = remaining.action;
    else if (project.step === "sound") {
      project.step = "render";
      project.status = "in_progress";
      project.statusText = "Sound cues approved, ready for rendering";
    } else {
      project.status = "ready";
      project.statusText = "Publishing kit approved";
    }
  }
  return { ...sample, projects, checkpoints, queue, activity: [...activity, ...sample.activity] };
}

/** The Projects page from sample data: the same filters, order and paging as the API. */
function projectsPage(data: StudioOverview, query: ProjectsQuery): ProjectsPage {
  const { page, pageSize, q, status, step, month, sort } = projectsQuerySchema.parse(query);
  const text = q.toLowerCase();
  const matching = data.projects
    .filter(
      (p) =>
        (!text || p.title.toLowerCase().includes(text)) &&
        (!status || p.status === status) &&
        (!step || p.step === step) &&
        (!month || p.updatedAt.startsWith(month)),
    )
    .sort((a, b) => {
      const byDate = b.updatedAt.localeCompare(a.updatedAt);
      const title = a.title.localeCompare(b.title);
      if (sort === "title") return title || a.id.localeCompare(b.id);
      return (sort === "oldest" ? -byDate : byDate) || title || a.id.localeCompare(b.id);
    });
  const projects = matching.slice((page - 1) * pageSize, page * pageSize);
  return {
    isSample: true,
    projects,
    checkpoints: data.checkpoints.filter((c) => projects.some((p) => p.id === c.projectId)),
    total: matching.length,
    all: data.projects.length,
    months: [...new Set(data.projects.map((p) => p.updatedAt.slice(0, 7)))].sort().reverse(),
    steps: STEPS.filter((s) => data.projects.some((p) => p.step === s.kind)).map((s) => s.kind),
  };
}

export const sampleStudioService: StudioService = {
  getOverview: () => Promise.resolve(overview(readEdits())),
  getProjects: (query) => Promise.resolve(projectsPage(overview(readEdits()), query)),
  async update(change) {
    const edits = readEdits();
    const queue = storedTopics(edits);
    if (change.type === "order") {
      if (change.ids.length !== queue.length || !queue.every((t) => change.ids.includes(t.id)))
        throw new Error("Invalid topic order.");
      const rank = new Map(change.ids.map((id, index) => [id, index]));
      edits.topics = queue.toSorted((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    } else if (change.type === "saveTopic") {
      if (!change.title.trim()) throw new Error("Enter a topic title.");
      const topic = topicSchema.parse({ ...change, id: change.id ?? crypto.randomUUID() });
      if (change.id && !queue.some((item) => item.id === change.id))
        throw new Error("This topic was removed. Reopen the queue to try again.");
      edits.topics = change.id
        ? queue.map((item) => (item.id === topic.id ? topic : item))
        : [...queue, topic];
    } else if (change.type === "removeTopic") {
      edits.topics = queue.filter((item) => item.id !== change.id);
    } else if (change.type === "restoreTopic") {
      const topic = topicSchema.parse(change.topic);
      if (!queue.some((item) => item.id === topic.id))
        edits.topics = queue.toSpliced(change.position, 0, topic);
    } else if (change.type === "undo") {
      edits.decisions = edits.decisions.filter((d) => d.id !== change.id);
    } else {
      const c = SAMPLE_OVERVIEW.checkpoints.find((item) => item.id === change.id);
      if (!c || edits.decisions.some((d) => d.id === change.id))
        throw new Error("This checkpoint is already closed.");
      if (c.review.kind === "choices" && !c.review.options[change.choice ?? -1])
        throw new Error("Select a title and thumbnail.");
      edits.decisions.unshift({
        id: change.id,
        choice: change.choice,
        at: new Date().toISOString().slice(0, 10),
      });
    }
    const next = JSON.stringify(editsSchema.parse(edits));
    storage.set(key, next);
    if (storage.get(key) !== next) throw new Error("Allow browser storage to save sample changes.");
    return Promise.resolve(overview(edits));
  },
};
