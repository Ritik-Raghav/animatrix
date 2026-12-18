/**
 * Import the creator's video-studio sounds into the Animatrix sound library (F17), once:
 *
 *   bun run --cwd apps/worker import:sounds ~/AI/video-studio
 *
 * Licences come from video-studio's ledger (`shared/audio/CREDITS.md`: Pixabay and YouTube Audio Library, every
 * page checked there for Content ID and AI generation). Effects the synthesis scripts made (`tools/synth_*.py`) are
 * our own. Anything else is skipped and listed, never guessed. Each file is copied once (by checksum) into the data
 * folder, with the measurements video-studio already made. Running it again adds only what's new.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { createPrismaClient } from "@animatrix/db";
import { soundAssetMetaSchema, soundCreditSchema, type SoundCredit } from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { pipelineTool } from "@animatrix/renderer";
import { loadConfig, pipelineConfig } from "../config";

const root = resolve(process.argv[2] ?? join(process.env.HOME ?? "", "AI/video-studio"));
const ledger = join(root, "shared/audio/CREDITS.md");
if (!existsSync(ledger)) throw new Error(`No video-studio ledger at ${ledger}.`);

type Row = { path: string; kind: "music" | "sfx"; credit: SoundCredit; instrumental: boolean };

/** The ledger's tables, read by their header names. */
function readLedger(): Row[] {
  const rows: Row[] = [];
  let kind: "music" | "sfx" = "sfx",
    licence: SoundCredit["licence"] = "unknown",
    instrumental = false,
    header: string[] = [];
  for (const line of readFileSync(ledger, "utf8").split("\n")) {
    if (line.startsWith("## ")) {
      kind = /music/i.test(line) ? "music" : "sfx";
      licence = /youtube audio library/i.test(line)
        ? "youtube-audio-library"
        : /pixabay/i.test(line)
          ? "pixabay"
          : "unknown";
      instrumental = false;
      header = [];
      continue;
    }
    if (/no vocals/i.test(line)) instrumental = true;
    if (!line.startsWith("|") || line.startsWith("|---")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells[0] === "File") {
      header = cells.map((c) => c.toLowerCase());
      continue;
    }
    const at = (name: string) => cells[header.indexOf(name)] ?? "";
    if (!cells[0]?.startsWith("videos/")) continue;
    const attribution = at("attribution");
    rows.push({
      path: cells[0],
      kind,
      instrumental,
      credit: soundCreditSchema.parse({
        title: at("title"),
        creator: at("creator") || at("artist"),
        page: (at("page").match(/https?:\/\/\S+/)?.[0] ?? "").replace(/[),]+$/, ""),
        licence,
        attribution: /not required/i.test(attribution) ? "" : attribution,
      }),
    });
  }
  return rows;
}

const expand = (token: string) => {
  const range = /^(.*)-(\d+)\.\.(\d+)$/.exec(token);
  if (!range) return [token];
  return Array.from({ length: Number(range[3]) - Number(range[2]) + 1 }, (_, i) => `${range[1]}-${Number(range[2]) + i}`); // prettier-ignore
};

/** Our own syntheses: names in the synthesis scripts' headers and the credits' "Our own syntheses …:" lines. */
function ownNames() {
  const names = new Set<string>();
  for (const f of readdirSync(join(root, "tools")).filter((f) => /^synth_.*\.py$/.test(f))) {
    const doc = readFileSync(join(root, "tools", f), "utf8").split('"""')[1] ?? "";
    for (const m of doc.matchAll(/\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+(?:\.\.\d+)?/g))
      for (const n of expand(m[0])) names.add(n);
  }
  for (const video of readdirSync(join(root, "videos"))) {
    const credits = join(root, "videos", video, "sound/CREDITS.md");
    if (!existsSync(credits)) continue;
    for (const m of readFileSync(credits, "utf8").matchAll(/^Our own syntheses?[^:]*:\s*(.+)$/gim))
      for (const token of m[1]!.replace(/\.$/, "").split(/,\s*/)) for (const n of expand(token.trim())) names.add(n); // prettier-ignore
  }
  return names;
}

/** Single events cut from a downloaded recording keep its licence ("Cut from these recordings …: a-0..2 (src)"). */
function cuts() {
  const out: { video: string; name: string; source: string }[] = [];
  for (const video of readdirSync(join(root, "videos"))) {
    const credits = join(root, "videos", video, "sound/CREDITS.md");
    if (!existsSync(credits)) continue;
    for (const m of readFileSync(credits, "utf8").matchAll(
      /^Cut from these recordings[^:]*:\s*(.+)$/gim,
    ))
      for (const item of m[1]!.matchAll(/([a-z0-9.-]+) \(([a-z0-9-]+)\)/g))
        for (const name of expand(item[1]!)) out.push({ video, name, source: item[2]! });
  }
  return out;
}

/** video-studio's own measurements: sfx_meta.json (effects) and music_map.json (tracks), by name. */
function knownMeasurements() {
  const sfx = new Map<string, Record<string, unknown>>(),
    music = new Map<string, Record<string, unknown>>();
  for (const video of readdirSync(join(root, "videos"))) {
    const dir = join(root, "videos", video, "sound");
    if (existsSync(join(dir, "sfx_meta.json")))
      for (const [k, v] of Object.entries(
        JSON.parse(readFileSync(join(dir, "sfx_meta.json"), "utf8")) as Record<string, Record<string, unknown>>, // prettier-ignore
      ))
        sfx.set(k, v);
    if (existsSync(join(dir, "music_map.json")))
      for (const m of JSON.parse(readFileSync(join(dir, "music_map.json"), "utf8")) as Record<
        string,
        unknown
      >[])
        // prettier-ignore
        music.set(join(video, String(m.file)), {
          duration: m.dur,
          tempo: m.tempo,
          firstBeat: m.first_beat,
          bounds: m.bounds,
          lastSound: m.last_sound,
          ending: m.ending,
          loud4s: m.loud4s,
        });
  }
  return { sfx, music };
}

const env = loadConfig();
const db = createPrismaClient({ connectionString: env.DATABASE_URL });
const store = new LocalStorage(pipelineConfig(env).dataDir);
const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".ogg": "audio/ogg" }; // prettier-ignore

async function main() {
  const workspace = await db.workspace.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const rows = readLedger();
  const own = ownNames();
  const measured = knownMeasurements();
  const listed = new Set(rows.map((r) => r.path));
  // Cuts from a listed recording: the same credit, marked as a cut.
  for (const cut of cuts()) {
    const source =
      rows.find(
        (r) => r.path.includes(`/sound/sfx/${cut.source}.`) && r.path.includes(cut.video),
      ) ?? rows.find((r) => basename(r.path, extname(r.path)) === cut.source);
    const dir = join(root, "videos", cut.video, "sound/sfx");
    const file = existsSync(dir) ? readdirSync(dir).find((f) => basename(f, extname(f)) === cut.name) : undefined; // prettier-ignore
    if (!source || !file) continue;
    const path = `videos/${cut.video}/sound/sfx/${file}`;
    if (listed.has(path)) continue;
    listed.add(path);
    rows.push({
      ...source,
      path,
      credit: { ...source.credit, title: `${source.credit.title} (cut)` },
    });
  }
  // Our own syntheses: in a long video's sfx folder, named by a synthesis script, not in the ledger.
  for (const video of readdirSync(join(root, "videos")).filter((v) => !v.startsWith("short-"))) {
    const dir = join(root, "videos", video, "sound/sfx");
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      const path = `videos/${video}/sound/sfx/${f}`;
      if (listed.has(path) || !own.has(basename(f, extname(f))) || !statSync(join(dir, f)).isFile())
        continue;
      listed.add(path);
      rows.push({
        path,
        kind: "sfx",
        instrumental: false,
        credit: soundCreditSchema.parse({ title: basename(f, extname(f)), creator: "The Numb Neuron", page: "", licence: "own" }), // prettier-ignore
      });
    }
  }
  const existing = await db.asset.findMany({
    where: { workspaceId: workspace.id, kind: "audio" },
    select: { sha256: true, meta: true },
  });
  const shas = new Set(existing.map((a) => a.sha256));
  const names = new Map(
    existing.map((a) => [soundAssetMetaSchema.safeParse(a.meta).data?.name ?? "", a.sha256]),
  );
  let added = 0;
  const missing: string[] = [];
  for (const row of rows) {
    const file = join(root, row.path);
    if (!existsSync(file)) {
      missing.push(row.path);
      continue;
    }
    const bytes = readFileSync(file);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (shas.has(sha256)) continue;
    const stem = basename(file, extname(file))
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-");
    let name = stem,
      n = 2;
    while (names.has(name) && names.get(name) !== sha256) name = `${stem}-${n++}`;
    const ext = extname(file).toLowerCase();
    const key = `library/sound/${sha256.slice(0, 20)}${ext}`;
    await store.put(key, bytes);
    const duration = Number(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]) // prettier-ignore
        .toString()
        .trim(),
    );
    const video = row.path.split("/")[1]!;
    await db.asset.create({
      data: {
        workspaceId: workspace.id,
        kind: "audio",
        storageKey: key,
        fileName: basename(file),
        mime: MIME[ext] ?? "application/octet-stream",
        bytes: BigInt(bytes.length),
        sha256,
        licence: row.credit,
        meta: JSON.parse(
          JSON.stringify(
            soundAssetMetaSchema.parse({
              role: row.kind,
              name,
              duration: Number.isFinite(duration) ? Math.round(duration * 100) / 100 : null,
              measure:
                (row.kind === "sfx"
                  ? measured.sfx.get(stem)
                  : measured.music.get(join(video, basename(file)))) ?? {},
              vocals:
                row.kind === "music" && row.instrumental
                  ? {
                      found: false,
                      heard: "Checked instrumental in video-studio (music_vocals.py).",
                    }
                  : null,
              origin: row.path,
            }),
          ),
        ) as object,
      },
    });
    shas.add(sha256);
    names.set(name, sha256);
    added++;
  }
  console.warn(
    `Imported ${added} sounds (${rows.length} listed, ${rows.length - added - missing.length} already there).`,
  );
  if (missing.length) console.warn(`Not found: ${missing.join(", ")}`);
  const unattributed: string[] = [];
  for (const video of readdirSync(join(root, "videos")).filter((v) => !v.startsWith("short-")))
    for (const part of ["sfx", "music"]) {
      const dir = join(root, "videos", video, "sound", part);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) {
        const path = `videos/${video}/sound/${part}/${f}`;
        if (listed.has(path) || !statSync(join(dir, f)).isFile()) continue;
        const sha = createHash("sha256")
          .update(readFileSync(join(dir, f)))
          .digest("hex");
        if (!shas.has(sha)) unattributed.push(path);
      }
    }
  if (unattributed.length)
    console.warn(`Skipped (no licence in the ledger and not ours): ${unattributed.join(", ")}`);
  await measureLibrary(workspace.id);
  await db.$disconnect();
}

/**
 * Measure every library sound that has no measurements yet (the mix's onset and loudness for effects,
 * music_map.py for tracks), once, so a Sound run never waits for it. No vocals check: these tracks were
 * already used in video-studio.
 */
async function measureLibrary(workspaceId: string) {
  const assets =
    (await db.asset.findMany({ where: { workspaceId, kind: "audio", deletedAt: null } })) // prettier-ignore
      .map((a) => ({ a, meta: soundAssetMetaSchema.parse(a.meta) }))
      .filter(({ meta }) => !Object.keys(meta.measure).length);
  if (!assets.length) return;
  const config = pipelineConfig(env);
  console.warn(`Measuring ${assets.length} sounds…`);
  const { files } = await pipelineTool<{
    files: { name: string; meta: Record<string, unknown> }[];
  }>(
    "sound_analyse",
    {
      files: assets.map(({ a, meta }) => ({ name: meta.name, path: store.path(a.storageKey), kind: meta.role })), // prettier-ignore
      device: "cpu",
    },
    { python: config.python, pipelineDir: config.dir },
  );
  for (const r of files) {
    const found = assets.find(({ meta }) => meta.name === r.name)!;
    await db.asset.update({
      where: { id: found.a.id },
      data: { meta: JSON.parse(JSON.stringify({ ...found.meta, measure: r.meta })) as object },
    });
  }
  console.warn(`Measured ${files.length} sounds.`);
}

await main();
