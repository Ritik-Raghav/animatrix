import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { homedir, platform as osPlatform, totalmem, arch as osArch } from "node:os";
import { join } from "node:path";

/*
 * What this computer can run (F04, M2b). The API reads the graphics card with the vendor's
 * own tool, with arguments as an array and a short timeout, never through a shell. When the
 * card can't be read (inside Docker, or no supported tool), the creator picks it instead.
 */

export interface GpuInfo {
  vendor: "nvidia" | "amd" | "apple";
  name: string;
  /** Memory a model can use on the GPU. On Apple silicon this is a share of RAM. */
  vramMb: number;
  /** Apple silicon: the GPU and the processor share one pool of memory. */
  unified: boolean;
}

export interface Hardware {
  gpu: GpuInfo | null;
  ramMb: number;
  /** Free space where Ollama keeps models, when that can be read. */
  freeDiskMb: number | null;
}

export type Run = (command: string, args: string[]) => Promise<string>;

const TIMEOUT_MS = 3_000;

export const runCommand: Run = (command, args) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 1 << 20 },
      (err, stdout) =>
        err ? reject(new Error(`${command} failed`, { cause: err })) : resolve(stdout),
    );
  });

/** `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits` → the largest GPU. */
export function parseNvidiaSmi(output: string): GpuInfo | null {
  const cards = output
    .trim()
    .split("\n")
    .map((line) => line.split(",").map((part) => part.trim()))
    .filter((parts) => parts.length >= 2 && Number.isFinite(Number(parts[1])))
    .map(([name, mb]) => ({ name: name!, vramMb: Number(mb) }));
  const best = cards.sort((a, b) => b.vramMb - a.vramMb)[0];
  return best ? { vendor: "nvidia", name: best.name, vramMb: best.vramMb, unified: false } : null;
}

/**
 * `rocm-smi --showmeminfo vram --json` and `--showproductname --json`. The key names vary
 * between ROCm versions, so this looks for them by pattern and gives up quietly.
 */
export function parseRocmSmi(memoryJson: string, nameJson: string): GpuInfo | null {
  try {
    const memory = JSON.parse(memoryJson) as Record<string, Record<string, string>>;
    const names = JSON.parse(nameJson) as Record<string, Record<string, string>>;
    let best: GpuInfo | null = null;
    for (const [card, fields] of Object.entries(memory)) {
      const total = Object.entries(fields).find(([k]) => /vram total memory/i.test(k))?.[1];
      const bytes = Number(total);
      if (!Number.isFinite(bytes) || bytes <= 0) continue;
      const info = names[card] ?? {};
      const name =
        Object.entries(info).find(([k]) =>
          /card series|card sku|product name|marketing/i.test(k),
        )?.[1] ?? "AMD graphics card";
      const vramMb = Math.round(bytes / 1024 / 1024);
      if (!best || vramMb > best.vramMb) best = { vendor: "amd", name, vramMb, unified: false };
    }
    return best;
  } catch {
    return null;
  }
}

/** Metal lets the GPU use about two thirds of a Mac's memory by default. */
export const APPLE_GPU_SHARE = 0.67;

export async function detectGpu(options: {
  platform?: string;
  arch?: string;
  ramMb: number;
  run?: Run;
}): Promise<GpuInfo | null> {
  const { platform = osPlatform(), arch = osArch(), ramMb, run = runCommand } = options;
  if (platform === "darwin" && arch === "arm64") {
    const name = await run("sysctl", ["-n", "machdep.cpu.brand_string"]).catch(
      () => "Apple silicon",
    );
    return {
      vendor: "apple",
      name: name.trim() || "Apple silicon",
      vramMb: Math.round(ramMb * APPLE_GPU_SHARE),
      unified: true,
    };
  }
  const nvidia = await run("nvidia-smi", [
    "--query-gpu=name,memory.total",
    "--format=csv,noheader,nounits",
  ]).then(parseNvidiaSmi, () => null);
  if (nvidia) return nvidia;
  const amd = await Promise.all([
    run("rocm-smi", ["--showmeminfo", "vram", "--json"]),
    run("rocm-smi", ["--showproductname", "--json"]),
  ]).then(
    ([memory, name]) => parseRocmSmi(memory, name),
    () => null,
  );
  return amd;
}

/** Where Ollama keeps models (its FAQ), most specific first. */
export function ollamaModelDirs(
  env: Record<string, string | undefined> = process.env,
  home = homedir(),
) {
  return [
    env.OLLAMA_MODELS,
    join(home, ".ollama", "models"),
    "/usr/share/ollama/.ollama/models",
    home,
  ].filter((p): p is string => Boolean(p));
}

/** Free space on the first of `paths` that exists. */
export async function freeDiskMb(paths: string[]): Promise<number | null> {
  for (const path of paths) {
    try {
      const stats = await statfs(path);
      return Math.round((stats.bavail * stats.bsize) / 1024 / 1024);
    } catch {
      // try the next one
    }
  }
  return null;
}

export async function detectHardware(
  options: { run?: Run; diskPaths?: string[] } = {},
): Promise<Hardware> {
  const ramMb = Math.round(totalmem() / 1024 / 1024);
  const [gpu, disk] = await Promise.all([
    detectGpu({ ramMb, ...(options.run ? { run: options.run } : {}) }),
    freeDiskMb(options.diskPaths ?? ollamaModelDirs()),
  ]);
  return { gpu, ramMb, freeDiskMb: disk };
}

// ─── Memory fit (F04-T17) ───────────────────────────────────────────────────

export type Fit = "well" | "slow" | "too_large";

/** Graphics memory the driver and display keep for themselves. */
const VRAM_RESERVE_GB = 0.4;
/** Share of RAM a model may take before the rest of the computer suffers. */
const RAM_SHARE = 0.65;
/** Ollama's own working memory on top of the weights. */
const RUNTIME_GB = 0.5;

/**
 * Memory a model needs at the 8k context Animatrix asks for: its weights, the attention cache
 * and the runtime. The cache grows with a dense model's size; mixture-of-experts models keep a
 * small one. An estimate, shown as "about".
 */
export function memoryNeedGb(model: {
  downloadGb: number;
  paramsB: number;
  activeB?: number;
}): number {
  const cache =
    model.activeB !== undefined ? 0.8 : Math.min(2.5, Math.max(0.4, model.paramsB * 0.09));
  return Math.round((model.downloadGb + cache + RUNTIME_GB) * 10) / 10;
}

/**
 * Runs well: fits in graphics memory. Runs slowly: part of it runs on the processor from RAM.
 * Too large: hidden.
 */
export function fitFor(
  needGb: number,
  hw: { vramGb: number; ramGb: number; unified: boolean },
): Fit {
  if (hw.unified) {
    if (needGb <= hw.vramGb) return "well";
    return needGb <= hw.ramGb * 0.85 ? "slow" : "too_large";
  }
  if (hw.vramGb > 0 && needGb <= hw.vramGb - VRAM_RESERVE_GB) return "well";
  return needGb <= Math.max(0, hw.vramGb - VRAM_RESERVE_GB) + hw.ramGb * RAM_SHARE
    ? "slow"
    : "too_large";
}
