import type { Database } from "@animatrix/db";
import {
  diskQuerySchema,
  soundAssetMetaSchema,
  type DiskCategory,
  type DiskItem,
  type DiskView,
} from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { Router, type Request } from "express";
import { statfs } from "node:fs/promises";
import { z } from "zod";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";
import { removeFolders } from "../files";

export interface StorageRouteDeps {
  db: Database;
  mode: "full" | "demo";
  storage?: LocalStorage;
}

/** A project's folders, each named by the project's id, with what the page calls them. */
const PROJECT_ROOTS = [
  ["voice", "Voice"],
  ["animation", "Animation"],
  ["sound", "Sound"],
  ["render", "Renders"],
] as const;
/** Top-level folders this page knows; anything else counts as Other and is never cleaned. */
const KNOWN = new Set([...PROJECT_ROOTS.map(([r]) => r), "clips", "speech", "library", "voice-runtime"]); // prettier-ignore
/** A loose Library file younger than this may be an upload still being saved. */
const SETTLING_MS = 60 * 60_000;
const usedSchema = z.object({ used: z.array(z.object({ name: z.string() })).default([]) });

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

interface Survey {
  categories: Record<DiskCategory, number>;
  items: DiskItem[];
  /** Folder keys whose project, animation or speech no longer exists. */
  strayFolders: { key: string; bytes: number }[];
  /** Library files no sound points at, old enough not to be an upload in progress. */
  strayFiles: { key: string; bytes: number }[];
  /** Removed Library sounds no mix version mentions: their rows and files can go. */
  removedSounds: { id: string; key: string; bytes: number }[];
}

/**
 * Storage (Settings group): what the data folder holds, by category and by project, animation
 * and speech, largest first, and a clean-up for leftovers. Items are deleted with their own
 * endpoints, which remove their files.
 */
export function storageRouter(deps: StorageRouteDeps): Router {
  const router = Router();
  const { db } = deps;
  if (deps.mode === "demo") return router;
  const path = "/workspaces/:workspaceId/storage";

  async function survey(workspaceId: string, store: LocalStorage): Promise<Survey> {
    const [projects, clips, speeches, assets, soundSteps] = await Promise.all([
      db.project.findMany({ where: { workspaceId, deletedAt: null }, select: { id: true, title: true } }), // prettier-ignore
      db.clip.findMany({ where: { workspaceId, deletedAt: null }, select: { id: true, title: true } }), // prettier-ignore
      db.speech.findMany({ where: { workspaceId, deletedAt: null }, select: { id: true, title: true } }), // prettier-ignore
      db.asset.findMany({
        where: { workspaceId, kind: "audio" },
        select: { id: true, storageKey: true, deletedAt: true, meta: true },
      }),
      // Every version of every mix, not only the current one: an earlier mix can be rebuilt.
      db.step.findMany({
        where: { kind: "sound", project: { workspaceId } },
        select: { artefacts: { select: { versions: { select: { content: true } } } } },
      }),
    ]);
    const categories = Object.fromEntries(
      ["projects", "animations", "speech", "library", "voice", "leftovers", "other"].map((c) => [
        c,
        0,
      ]),
    ) as Record<DiskCategory, number>;
    const items: DiskItem[] = [];
    const strayFolders: Survey["strayFolders"] = [];

    // Projects: one folder per root, each named by the project's id.
    const projectIds = new Set(projects.map((p) => p.id));
    const parts = new Map<string, { label: string; bytes: number }[]>();
    for (const [root, label] of PROJECT_ROOTS)
      for (const child of await store.children(root)) {
        const key = `${root}/${child.name}`;
        const bytes = child.dir ? await store.folderSize(key) : ((await store.fileInfo(key))?.bytes ?? 0); // prettier-ignore
        if (projectIds.has(child.name)) {
          const list = parts.get(child.name) ?? [];
          list.push({ label, bytes });
          parts.set(child.name, list);
        } else strayFolders.push({ key, bytes });
      }
    for (const p of projects) {
      const list = parts.get(p.id) ?? [];
      const bytes = list.reduce((n, x) => n + x.bytes, 0);
      categories.projects += bytes;
      items.push({ kind: "project", id: p.id, title: p.title, href: `/projects/${p.id}`, bytes, parts: list }); // prettier-ignore
    }

    // Animations and speeches: one folder each.
    for (const [root, rows, kind, category, href] of [
      ["clips", clips, "animation", "animations", "/animation/"],
      ["speech", speeches, "speech", "speech", "/speech/"],
    ] as const) {
      const live = new Map(rows.map((r) => [r.id, r.title]));
      const sizes = new Map<string, number>();
      for (const child of await store.children(root)) {
        const key = `${root}/${child.name}`;
        const bytes = child.dir ? await store.folderSize(key) : ((await store.fileInfo(key))?.bytes ?? 0); // prettier-ignore
        if (live.has(child.name)) sizes.set(child.name, bytes);
        else strayFolders.push({ key, bytes });
      }
      for (const [id, title] of live) {
        const bytes = sizes.get(id) ?? 0;
        categories[category] += bytes;
        items.push({ kind, id, title, href: href + id, bytes, parts: [] });
      }
    }

    // The Library: files its sounds point at, removed sounds, and stray files.
    const mentioned = new Set(
      soundSteps.flatMap((s) =>
        s.artefacts.flatMap(
          (a) =>
          a.versions.flatMap((v) => usedSchema.safeParse(v.content).data?.used.map((u) => u.name) ?? []), // prettier-ignore
        ),
      ),
    );
    const byKey = new Map(assets.map((a) => [a.storageKey, a]));
    const removedSounds: Survey["removedSounds"] = [];
    const strayFiles: Survey["strayFiles"] = [];
    const walk = async (key: string): Promise<void> => {
      for (const child of await store.children(key)) {
        const sub = `${key}/${child.name}`;
        if (child.dir) {
          await walk(sub);
          continue;
        }
        const info = await store.fileInfo(sub);
        if (!info) continue;
        const asset = byKey.get(sub);
        const name = asset && soundAssetMetaSchema.safeParse(asset.meta).data?.name;
        if (asset && (!asset.deletedAt || (name && mentioned.has(name))))
          categories.library += info.bytes;
        else if (asset) removedSounds.push({ id: asset.id, key: sub, bytes: info.bytes });
        else if (Date.now() - info.modified.getTime() > SETTLING_MS)
          strayFiles.push({ key: sub, bytes: info.bytes });
        else categories.library += info.bytes;
      }
    };
    await walk("library");

    categories.voice = await store.folderSize("voice-runtime");
    for (const child of await store.children(""))
      if (!KNOWN.has(child.name))
        categories.other += child.dir
          ? await store.folderSize(child.name)
          : ((await store.fileInfo(child.name))?.bytes ?? 0);
    categories.leftovers = [...strayFolders, ...strayFiles, ...removedSounds].reduce((n, x) => n + x.bytes, 0); // prettier-ignore
    items.sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title));
    return { categories, items, strayFolders, strayFiles, removedSounds };
  }

  async function disk(folder: string) {
    try {
      const s = await statfs(folder);
      return { free: s.bavail * s.bsize, size: s.blocks * s.bsize };
    } catch {
      return { free: null, size: null };
    }
  }

  router.get(path, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const store = deps.storage;
    if (!store) throw HttpError.unavailable("File storage is unavailable.");
    const { page, pageSize } = diskQuerySchema.parse(req.query);
    const found = await survey(workspaceId, store);
    const view: DiskView = {
      folder: store.root,
      disk: await disk(store.root),
      used: Object.values(found.categories).reduce((n, b) => n + b, 0),
      categories: Object.entries(found.categories).map(([id, bytes]) => ({ id: id as DiskCategory, bytes })), // prettier-ignore
      leftovers: {
        bytes: found.categories.leftovers,
        folders: found.strayFolders.length,
        files: found.strayFiles.length + found.removedSounds.length,
      },
      items: found.items.slice((page - 1) * pageSize, page * pageSize),
      total: found.items.length,
    };
    res.set("Cache-Control", "no-store").json(view);
  });

  /** Removes the leftovers: folders of deleted items, removed sounds and stray Library files. */
  router.post(`${path}/clean`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const store = deps.storage;
    if (!store) throw HttpError.unavailable("File storage is unavailable.");
    const found = await survey(workspaceId, store);
    let freedBytes = await removeFolders(
      store,
      found.strayFolders.map((f) => f.key),
      req.log,
    );
    for (const file of found.strayFiles) {
      await store.delete(file.key);
      freedBytes += file.bytes;
    }
    if (found.removedSounds.length) {
      await db.asset.deleteMany({ where: { id: { in: found.removedSounds.map((s) => s.id) } } });
      for (const sound of found.removedSounds) {
        await store.delete(sound.key);
        freedBytes += sound.bytes;
      }
    }
    res.json({ freedBytes });
  });

  return router;
}
