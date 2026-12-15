import type { Pronunciation } from "@animatrix/shared";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Rewrites the text with the workspace's pronunciation dictionary before synthesis (F05-T04).
 * Matches whole words only, ignoring case, so "pole" never changes "polar" or "Poles'".
 * Longer entries win, so "black hole" is replaced before "hole".
 */
export function applyPronunciations(text: string, entries: readonly Pronunciation[]): string {
  const usable = entries.filter((e) => e.word.trim() && e.spoken.trim());
  if (!usable.length) return text;
  const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const byWord = new Map(usable.map((e) => [key(e.word), e.spoken.trim()]));
  const words = [...byWord.keys()].sort((a, b) => b.length - a.length);
  // A word boundary that understands letters beyond ASCII, digits and apostrophes.
  const alternatives = words.map((w) => escape(w).replace(/ /g, "\\s+")).join("|");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}'’-])(?:${alternatives})(?![\\p{L}\\p{N}'’-])`,
    "giu",
  );
  return text.replace(pattern, (match) => byWord.get(key(match)) ?? match);
}
