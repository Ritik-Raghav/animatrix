/**
 * Local file storage for audio and other large artefacts (M4a). The API and worker share one
 * folder (ANIMATRIX_DATA_DIR; a volume in Docker). S3-compatible storage arrives in M5 behind
 * the same methods. Node only: exported as `@animatrix/shared/storage`.
 */
import { createReadStream, type ReadStream } from "node:fs";
import { lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

export class StorageKeyError extends Error {
  override name = "StorageKeyError";
}

/** Keys are relative, slash-separated paths: letters, digits, dot, dash and underscore. */
const KEY = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;

export class LocalStorage {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** The absolute path of a key, for tools that read files. Refuses anything outside the root. */
  path(key: string): string {
    if (!KEY.test(key) || key.split("/").some((part) => part === "." || part === ".."))
      throw new StorageKeyError(`"${key}" isn't a valid storage key.`);
    const full = resolve(join(this.root, key));
    if (!full.startsWith(this.root + sep))
      throw new StorageKeyError(`"${key}" is outside storage.`);
    return full;
  }

  /** Writes atomically: readers see the old file or the new one, never half of it. */
  async put(key: string, data: Uint8Array | string): Promise<string> {
    const full = this.path(key);
    await mkdir(dirname(full), { recursive: true });
    const tmp = `${full}.${randomUUID()}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, full);
    return full;
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  stream(key: string, range?: { start: number; end: number }): ReadStream {
    return createReadStream(this.path(key), range);
  }

  async size(key: string): Promise<number | null> {
    try {
      return (await stat(this.path(key))).size;
    } catch {
      return null;
    }
  }

  async exists(key: string): Promise<boolean> {
    return (await this.size(key)) !== null;
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  /** The folders and files directly inside a folder key ([] if it doesn't exist). */
  async children(key: string): Promise<{ name: string; dir: boolean }[]> {
    const dir = key ? this.path(key) : this.root;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    return entries.map((e) => ({ name: e.name, dir: e.isDirectory() }));
  }

  /** Size and last change of a file key, or null when it isn't there. */
  async fileInfo(key: string): Promise<{ bytes: number; modified: Date } | null> {
    const s = await lstat(this.path(key)).catch(() => null);
    return s?.isFile() ? { bytes: s.size, modified: s.mtime } : null;
  }

  /** Bytes under a folder key (0 if it doesn't exist). Links aren't followed. */
  async folderSize(key: string): Promise<number> {
    const walk = async (dir: string): Promise<number> => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      let total = 0;
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) total += await walk(full);
        else total += (await lstat(full).catch(() => null))?.size ?? 0;
      }
      return total;
    };
    return walk(this.path(key));
  }

  /** Removes everything under a folder key, such as one project's takes. Returns the bytes freed. */
  async deleteFolder(key: string): Promise<number> {
    const bytes = await this.folderSize(key);
    await rm(this.path(key), { recursive: true, force: true });
    return bytes;
  }
}
