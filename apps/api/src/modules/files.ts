import type { LocalStorage } from "@animatrix/shared/storage";

/** Every folder a project's files live in: takes and narration, animation, sound mix, renders. */
export const projectFolders = (id: string) =>
  ["voice", "animation", "sound", "render"].map((root) => `${root}/${id}`);

/**
 * Deletes folders from the data directory after their database row is gone, and returns the
 * bytes freed. A folder that can't be removed is logged, not thrown: the record is already
 * deleted, so the creator shouldn't see an error for leftover files.
 */
export async function removeFolders(
  storage: LocalStorage | undefined,
  keys: string[],
  log?: { warn: (obj: object, msg: string) => void },
): Promise<number> {
  if (!storage) return 0;
  let freed = 0;
  for (const key of keys) {
    try {
      freed += await storage.deleteFolder(key);
    } catch (err) {
      log?.warn({ err, key }, "couldn't delete files");
    }
  }
  return freed;
}
