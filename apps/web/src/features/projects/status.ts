import type { StripTone } from "@/components/progress-strip";
import type { ProjectStatus } from "../home/types";

export const STATUS: Record<
  ProjectStatus,
  { label: string; tone: "rough" | "waiting" | "done" | "neutral"; strip: StripTone }
> = {
  in_progress: { label: "In progress", tone: "rough", strip: "progress" },
  waiting: { label: "Waiting for you", tone: "waiting", strip: "waiting" },
  ready: { label: "Ready to upload", tone: "done", strip: "done" },
  published: { label: "Published", tone: "neutral", strip: "done" },
};
