import { createHash, randomUUID } from "node:crypto";
import type { Database } from "@animatrix/db";
import {
  addSoundQuerySchema,
  clipContentSchema,
  LICENCES,
  libraryQuerySchema,
  licenceProblem,
  pageLibrary,
  narrationSchema,
  renderSchema,
  soundAssetMetaSchema,
  soundCreditSchema,
  speechContentSchema,
  type LibraryItem,
} from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";
import { saveRecording } from "../projects/recording";

export interface LibraryRouteDeps {
  db: Database;
  mode: "full" | "demo";
  storage?: LocalStorage;
}

const W = "/api/v1/workspaces/current";
const uuid = z.uuid();
const usedSchema = z.object({ used: z.array(z.object({ name: z.string() })).default([]) });

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "sound";

/**
 * The library (F24): sounds with their licences and where each is used, plus what the studio
 * made. Sounds can be added (with a licence that passes the Sound step's rules) and removed
 * when no current mix uses them.
 */
export function libraryRouter(deps: LibraryRouteDeps): Router {
  const router = Router();
  const { db } = deps;
  if (deps.mode === "demo") return router;
  const path = "/workspaces/:workspaceId/library";

  /** Sound names each project's current mix uses. */
  async function usage(workspaceId: string) {
    const steps = await db.step.findMany({
      where: { kind: "sound", project: { workspaceId, deletedAt: null } },
      select: {
        project: { select: { id: true, title: true } },
        artefacts: { select: { currentVersion: { select: { content: true } } } },
      },
    });
    const used = new Map<string, { title: string; href: string }[]>();
    for (const s of steps) {
      // Only the names matter here: read just them, so an older mix's shape can't hide its use.
      const sound = usedSchema.safeParse(s.artefacts[0]?.currentVersion?.content).data;
      for (const u of sound?.used ?? []) {
        const list = used.get(u.name) ?? [];
        if (!list.some((p) => p.href.includes(s.project.id)))
          list.push({ title: s.project.title, href: `/projects/${s.project.id}?step=sound` });
        used.set(u.name, list);
      }
    }
    return used;
  }

  async function items(workspaceId: string): Promise<LibraryItem[]> {
    const [assets, used, projects, speeches, clips] = await Promise.all([
      db.asset.findMany({
        where: { workspaceId, kind: "audio", deletedAt: null },
        orderBy: { createdAt: "desc" },
      }),
      usage(workspaceId),
      db.project.findMany({
        where: { workspaceId, deletedAt: null },
        select: {
          id: true,
          title: true,
          steps: {
            where: { kind: { in: ["voice", "render"] } },
            select: {
              kind: true,
              artefacts: { select: { currentVersion: { select: { content: true, createdAt: true } } } }, // prettier-ignore
            },
          },
        },
      }),
      db.speech.findMany({ where: { workspaceId, deletedAt: null } }),
      db.clip.findMany({ where: { workspaceId, deletedAt: null } }),
    ]);
    const out: LibraryItem[] = [];
    for (const a of assets) {
      const meta = soundAssetMetaSchema.safeParse(a.meta).data;
      const credit = soundCreditSchema.safeParse(a.licence).data;
      if (!meta) continue;
      const usedIn = used.get(meta.name) ?? [];
      const file = `${W}/library/sounds/${a.id}/file`;
      out.push({
        id: a.id,
        type: meta.role,
        title: credit?.title || meta.name,
        byline: credit?.creator || (credit?.licence === "own" ? "Studio synthesis" : ""),
        // Added by the creator (a pick or an upload), or imported with the studio's library.
        origin:
          meta.origin === "upload" || meta.origin.startsWith("https://") ? "upload" : "library",
        duration: meta.duration,
        bytes: Number(a.bytes),
        licence: credit
          ? { id: credit.licence, label: LICENCES[credit.licence].label, problem: licenceProblem(credit) } // prettier-ignore
          : null,
        credit:
          credit && credit.licence !== "own"
            ? credit.attribution || `${credit.title} by ${credit.creator} (${LICENCES[credit.licence].label})${credit.page ? ` ${credit.page}` : ""}` // prettier-ignore
            : null,
        page: credit?.page || null,
        vocals: Boolean(meta.vocals?.found),
        usedIn,
        playUrl: file,
        downloadUrl: `${file}?download=1`,
        href: null,
        removable: usedIn.length === 0,
        createdAt: a.createdAt.toISOString(),
      });
    }
    for (const p of projects) {
      const content = (kind: string) =>
        p.steps.find((s) => s.kind === kind)?.artefacts[0]?.currentVersion;
      const voice = content("voice");
      const narration = narrationSchema.safeParse(voice?.content).data;
      if (voice && narration) {
        const base = `${W}/projects/${p.id}/voice/audio`;
        out.push({
          id: `narration:${p.id}`,
          type: "voice",
          title: `${p.title}: narration`,
          byline: narration.voice.voiceName,
          origin: "narration",
          duration: narration.duration,
          bytes: null,
          licence: null,
          credit: null,
          page: null,
          vocals: false,
          usedIn: [{ title: p.title, href: `/projects/${p.id}?step=voice` }],
          playUrl: `${base}/narration.mp3`,
          downloadUrl: `${base}/narration.wav`,
          href: `/projects/${p.id}?step=voice`,
          removable: false,
          createdAt: voice.createdAt.toISOString(),
        });
      }
      const render = content("render");
      const report = renderSchema.safeParse(render?.content).data;
      if (render && report) {
        const base = `${W}/projects/${p.id}/render/media`;
        out.push({
          id: `render:${p.id}`,
          type: "video",
          title: `${p.title}: master`,
          byline: `${report.width} × ${report.height}, ${report.fps} fps`,
          origin: "render",
          duration: report.frames / report.fps,
          bytes: report.bytes,
          licence: null,
          credit: null,
          page: null,
          vocals: false,
          usedIn: [{ title: p.title, href: `/projects/${p.id}?step=render` }],
          playUrl: `${base}/proxy.mp4`,
          downloadUrl: `${base}/master.mp4?download=1`,
          href: `/projects/${p.id}?step=render`,
          removable: false,
          createdAt: render.createdAt.toISOString(),
        });
      }
    }
    for (const s of speeches) {
      const content = speechContentSchema.safeParse(s.content).data;
      const audio = content?.narration;
      if (!audio) continue;
      const base = `${W}/speech/${s.id}/media/${audio.buildId}`;
      out.push({
        id: `speech:${s.id}`,
        type: "voice",
        title: s.title,
        byline: `Text to speech, ${audio.voice.voiceName}`,
        origin: "speech",
        duration: audio.duration,
        bytes: null,
        licence: null,
        credit: null,
        page: null,
        vocals: false,
        usedIn: [],
        playUrl: `${base}/narration.mp3`,
        downloadUrl: `${base}/narration.wav?download=1`,
        href: `/speech/${s.id}`,
        removable: false,
        createdAt: s.updatedAt.toISOString(),
      });
    }
    for (const c of clips) {
      const content = clipContentSchema.safeParse(c.content).data;
      for (const r of content?.renders ?? []) {
        const file = `${W}/clips/${c.id}/media/${r.quality}-r${r.revision}.mp4`;
        out.push({
          id: `clip:${c.id}:${r.quality}:${r.revision}`,
          type: "video",
          title: c.title,
          byline: `Animation, ${r.quality === "4k" ? "4K" : "1080p"}`,
          origin: "animation",
          duration: c.seconds,
          bytes: r.bytes,
          licence: null,
          credit: null,
          page: null,
          vocals: false,
          usedIn: [],
          playUrl: file,
          downloadUrl: `${file}?download=1`,
          href: `/animation/${c.id}`,
          removable: false,
          createdAt: r.at,
        });
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function sound(workspaceId: string, id: unknown) {
    const parsed = uuid.safeParse(id);
    const row = parsed.success
      ? await db.asset.findFirst({ where: { id: parsed.data, workspaceId, kind: "audio", deletedAt: null } }) // prettier-ignore
      : null;
    if (!row) throw HttpError.notFound("No sound with that id.");
    return row;
  }

  // The list is built from several tables (sounds, projects, speeches, animations), so it's
  // filtered and paged here, and only the page goes to the browser.
  router.get(path, async (req, res) => {
    const query = libraryQuerySchema.parse(req.query);
    res.set("Cache-Control", "no-store").json(pageLibrary(await items(workspaceOf(req)), query));
  });

  router.get(`${path}/sounds/:assetId/file`, async (req, res) => {
    const row = await sound(workspaceOf(req), req.params.assetId);
    if (!deps.storage || !(await deps.storage.exists(row.storageKey)))
      throw HttpError.notFound("The sound file is missing.");
    if (req.query.download === "1") res.attachment(row.fileName);
    res
      .set("Cache-Control", "private, max-age=3600")
      .type(row.mime)
      .sendFile(deps.storage.path(row.storageKey), { dotfiles: "allow" });
  });

  /** Adds a sound the creator brings, with a licence the Sound step accepts. */
  router.post(`${path}/sounds`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const q = addSoundQuerySchema.parse(req.query);
    if (!deps.storage) throw HttpError.unavailable("Sound storage is unavailable.");
    const upload = `library/sound/upload-${randomUUID()}`;
    try {
      const found = await saveRecording(req, deps.storage, upload, {
        limit: 200_000_000,
        artwork: true,
        what: "sound",
      });
      const bytes = await deps.storage.get(upload);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const credit = { title: q.title, creator: q.creator, page: q.page, licence: q.licence, attribution: q.attribution }; // prettier-ignore
      const existing = await db.asset.findFirst({ where: { workspaceId, sha256, kind: "audio" } });
      if (existing && !existing.deletedAt)
        throw HttpError.conflict(`This file is already in the library as “${soundCreditSchema.safeParse(existing.licence).data?.title ?? existing.fileName}”.`); // prettier-ignore
      const taken = new Set(
        (
          await db.asset.findMany({ where: { workspaceId, kind: "audio" }, select: { meta: true } })
        ).map((a) => soundAssetMetaSchema.safeParse(a.meta).data?.name),
      );
      const stem = slug(q.title);
      let name = stem,
        n = 2;
      while (taken.has(name)) name = `${stem}-${n++}`;
      const meta = {
        role: q.role,
        name,
        duration: Math.round(found.duration * 100) / 100,
        measure: {},
        vocals: null,
        // The Sound step measures new sounds (loudness, onset, a music map) before using them.
        origin: q.page || "upload",
      };
      if (existing) {
        await db.asset.update({
          where: { id: existing.id },
          data: { deletedAt: null, licence: credit, meta },
        });
      } else {
        const key = `library/sound/${sha256.slice(0, 20)}.${found.format_name}`;
        await deps.storage.put(key, bytes);
        await db.asset.create({
          data: {
            workspaceId,
            kind: "audio",
            storageKey: key,
            fileName: `${name}.${found.format_name}`,
            mime: found.format_name === "mp3" ? "audio/mpeg" : `audio/${found.format_name}`,
            bytes: BigInt(bytes.length),
            sha256,
            licence: credit,
            meta,
          },
        });
      }
    } finally {
      await deps.storage.delete(upload).catch(() => undefined);
    }
    res.status(201).json(pageLibrary(await items(workspaceId)));
  });

  router.delete(`${path}/sounds/:assetId`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await sound(workspaceId, req.params.assetId);
    const name = soundAssetMetaSchema.safeParse(row.meta).data?.name;
    const usedIn = name ? ((await usage(workspaceId)).get(name) ?? []) : [];
    if (usedIn.length)
      throw HttpError.conflict(`${usedIn.map((u) => u.title).join(", ")} uses this sound. Remove it from that mix first.`); // prettier-ignore
    // Kept on disk: a mix made earlier can still be rebuilt, and adding it again restores it.
    await db.asset.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
    res.json(pageLibrary(await items(workspaceId)));
  });

  return router;
}
