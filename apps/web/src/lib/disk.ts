/** A file size for people: "1.2 GB", "465 MB", "84 KB", or "Empty". */
export function formatSize(bytes: number): string {
  if (bytes <= 0) return "Empty";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** "Freed 465 MB on this computer.", or nothing when the files were too small to mention. */
export function freedNote(bytes: number): string | undefined {
  if (bytes < 1e6) return undefined;
  return `Freed ${formatSize(bytes)} on this computer.`;
}
