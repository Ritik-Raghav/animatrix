import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hubCache, managedPython, modelInstalled, readRuntime, voicePython, writeRuntime } from "./runtime"; // prettier-ignore

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "voice-runtime-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("the local voice on disk", () => {
  it("finds the shared Hugging Face cache the way huggingface_hub does", () => {
    expect(hubCache({ HF_HUB_CACHE: "/x/hub" })).toBe("/x/hub");
    expect(hubCache({ HF_HOME: "/hf" })).toBe("/hf/hub");
    expect(hubCache({ XDG_CACHE_HOME: "/c" })).toBe("/c/huggingface/hub");
  });

  it("counts a model as installed only when a snapshot has files and no blob is half-written", async () => {
    const cache = join(dir, "hub");
    const model = join(cache, "models--Qwen--Voice");
    expect(await modelInstalled("Qwen/Voice", cache)).toBe(false);
    await mkdir(join(model, "snapshots", "abc"), { recursive: true });
    expect(await modelInstalled("Qwen/Voice", cache)).toBe(false);
    await writeFile(join(model, "snapshots", "abc", "config.json"), "{}");
    await mkdir(join(model, "blobs"), { recursive: true });
    await writeFile(join(model, "blobs", "123.incomplete"), "");
    expect(await modelInstalled("Qwen/Voice", cache)).toBe(false);
    await rm(join(model, "blobs", "123.incomplete"));
    expect(await modelInstalled("Qwen/Voice", cache)).toBe(true);
  });

  it("prefers Animatrix's own install, and ignores the plain python3 default", async () => {
    const data = join(dir, "data");
    expect(await voicePython(data, "python3")).toBeNull();
    const python = join(dir, "python");
    await writeFile(python, "");
    await writeRuntime(data, { python, installedAt: "2026-12-18", downloaded: ["Qwen/Voice"] });
    expect(await readRuntime(data)).toMatchObject({ downloaded: ["Qwen/Voice"] });
    expect(managedPython(data)).toBe(python);
    expect(await voicePython(data, "/own/python")).toEqual({ python, source: "managed" });
  });
});
