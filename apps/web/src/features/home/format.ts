const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "4 Dec": the studio's dates are always shown day-first (British English). */
export function formatDay(iso: string): string {
  return DAY.format(new Date(`${iso}T12:00:00Z`));
}

/** Until the channel profile supplies its own narration pace. */
export const SAMPLE_WORDS_PER_MINUTE = 150;

export function scriptEstimate(text: string) {
  const words = text.match(/\S+/gu)?.length ?? 0;
  const seconds = Math.ceil((words * 60) / SAMPLE_WORDS_PER_MINUTE);
  const duration = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return { words, duration };
}

/** Split narration locally, keeping explicit breaks and punctuation. */
export function splitScript(script: string) {
  const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
  return script
    .split(/\r?\n/u)
    .flatMap((line) => Array.from(sentences.segment(line), (s) => s.segment.trim()))
    .filter(Boolean);
}
