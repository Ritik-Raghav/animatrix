/** "Freed 465 MB on this computer.", or nothing when the files were too small to mention. */
export function freedNote(bytes: number): string | undefined {
  if (bytes < 1e6) return undefined;
  const gb = bytes / 1e9;
  const size = gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
  return `Freed ${size} on this computer.`;
}
