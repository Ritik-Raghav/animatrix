import type { SpeechPace, SpeechView } from "@animatrix/shared";

export type SpeechTone = "working" | "done" | "flagged" | "failed" | "idle";

/** Words a second each pace aims for, as step 3's checks do (2.6 for explainers, 3 for Shorts). */
export const PACE_WPS: Record<SpeechPace, number> = { explainer: 2.6, short: 3 };
export const PACE_LABEL: Record<SpeechPace, string> = {
  explainer: "Explainer pace",
  short: "Shorts pace",
};

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Where a speech stands, in words, from its latest job and its audio. */
export function speechStatus(speech: SpeechView): { label: string; tone: SpeechTone } {
  const job = speech.job;
  if (job && (job.state === "queued" || job.state === "running")) {
    const what = job.lineId ? "Redoing a line" : "Voicing";
    return {
      label: job.state === "queued" ? `${what}, waiting` : `${what}, ${job.progress}%`,
      tone: "working",
    };
  }
  if (job?.state === "failed") return { label: "Failed", tone: "failed" };
  if (!speech.audio) return { label: "Not voiced", tone: "idle" };
  if (speech.outOfDate) return { label: "Text changed", tone: "flagged" };
  const flagged = speech.lines.filter((l) => l.warnings.length).length;
  if (flagged)
    return { label: `${flagged} ${flagged === 1 ? "line" : "lines"} to check`, tone: "flagged" };
  return { label: "Ready", tone: "done" };
}

export const TONE_CLASS: Record<SpeechTone, string> = {
  working: "text-blue",
  done: "text-green",
  flagged: "text-amber",
  failed: "text-red",
  idle: "text-text-2",
};
