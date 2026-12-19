import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalStorage, StorageKeyError } from "./storage";

describe("local storage", () => {
  let root: string;
  let storage: LocalStorage;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "animatrix-storage-"));
    storage = new LocalStorage(root);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("writes, reads, sizes and deletes by key", async () => {
    const key = "projects/p1/voice/takes/t1.wav";
    await storage.put(key, new Uint8Array([1, 2, 3]));
    expect([...(await storage.get(key))]).toEqual([1, 2, 3]);
    expect(await storage.size(key)).toBe(3);
    expect(storage.path(key)).toBe(join(root, "projects/p1/voice/takes/t1.wav"));
    await storage.put("projects/p1/render/a.mp4", "12345");
    expect(await storage.folderSize("projects/p1")).toBe(8);
    expect(await storage.deleteFolder("projects/p1")).toBe(8);
    expect(await storage.exists(key)).toBe(false);
    expect(await storage.deleteFolder("projects/p1")).toBe(0);
  });

  it("leaves no temporary files behind", async () => {
    await storage.put("a/b.txt", "one");
    await storage.put("a/b.txt", "two");
    expect(await readdir(join(root, "a"))).toEqual(["b.txt"]);
    expect((await storage.get("a/b.txt")).toString()).toBe("two");
  });

  it("refuses keys that could escape the folder", () => {
    for (const key of ["../etc/passwd", "a/../../b", "/abs", "a//b", "a/./b", "", "a b", "a\\b"])
      expect(() => storage.path(key), key).toThrow(StorageKeyError);
  });
});
