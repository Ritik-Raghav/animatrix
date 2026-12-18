import type { ClipFormat, ClipView } from "@animatrix/shared";

export type ClipTone = "working" | "done" | "ready" | "failed" | "idle";

/** Where an animation stands, in words, from its latest job and what it has made. */
export function clipStatus(clip: ClipView): { label: string; tone: ClipTone } {
  const job = clip.job;
  if (job && (job.state === "queued" || job.state === "running")) {
    const what = job.kind === "clip_render" ? "Rendering" : "Generating";
    return {
      label: job.state === "queued" ? `${what}, waiting` : `${what}, ${job.progress}%`,
      tone: "working",
    };
  }
  if (job?.state === "failed")
    return { label: job.kind === "clip_render" ? "Render failed" : "Failed", tone: "failed" };
  if (clip.renders.some((r) => r.current)) return { label: "Rendered", tone: "done" };
  if (clip.preview) return { label: "Ready to render", tone: "ready" };
  return { label: "Not generated", tone: "idle" };
}

export const TONE_CLASS: Record<ClipTone, string> = {
  working: "text-blue",
  done: "text-green",
  ready: "text-amber",
  failed: "text-red",
  idle: "text-text-2",
};

export const lengthLabel = (s: number) =>
  s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;

export const shapeLabel = (f: ClipFormat) => (f === "short" ? "Portrait" : "Landscape");
