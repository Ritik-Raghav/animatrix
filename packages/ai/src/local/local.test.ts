import { describe, expect, it } from "vitest";
import { createAdapter } from "../create-adapter";
import { localTiers, withCapability } from "../registry";
import { fakeFetch } from "../test/fake-fetch";
import type { LlmAdapter, StructuredResult } from "../types";
import { classTiers, LOCAL_CATALOGUE, libraryUrl } from "./catalogue";
import { checkModel, longPrompt } from "./check";
import {
  detectGpu,
  fitFor,
  memoryNeedGb,
  ollamaModelDirs,
  parseNvidiaSmi,
  parseRocmSmi,
  type Run,
} from "./hardware";
import {
  deleteOllamaModel,
  PullError,
  pullOllamaModel,
  unloadOllamaModels,
  type PullProgress,
} from "./ollama-ops";
import { SchemaError } from "../errors";

describe("hardware detection", () => {
  it("reads nvidia-smi and picks the largest card", () => {
    expect(parseNvidiaSmi("NVIDIA GeForce RTX 3050 6GB Laptop GPU, 6144\n")).toEqual({
      vendor: "nvidia",
      name: "NVIDIA GeForce RTX 3050 6GB Laptop GPU",
      vramMb: 6144,
      unified: false,
    });
    expect(parseNvidiaSmi("A, 8192\nB, 24576\n")?.name).toBe("B");
    expect(parseNvidiaSmi("NVIDIA-SMI has failed")).toBeNull();
  });

  it("reads rocm-smi whatever its key names", () => {
    const memory = JSON.stringify({
      card0: { "VRAM Total Memory (B)": String(16 * 1024 ** 3), "VRAM Total Used Memory (B)": "1" },
    });
    const names = JSON.stringify({ card0: { "Card Series": "Radeon RX 7800 XT" } });
    expect(parseRocmSmi(memory, names)).toEqual({
      vendor: "amd",
      name: "Radeon RX 7800 XT",
      vramMb: 16384,
      unified: false,
    });
    expect(parseRocmSmi("not json", "{}")).toBeNull();
  });

  it("tries NVIDIA, then AMD, and treats Apple silicon as shared memory", async () => {
    const calls: string[] = [];
    const none: Run = (cmd) => {
      calls.push(cmd);
      return Promise.reject(new Error("ENOENT"));
    };
    expect(
      await detectGpu({ platform: "linux", arch: "x64", ramMb: 16_000, run: none }),
    ).toBeNull();
    expect(calls).toEqual(["nvidia-smi", "rocm-smi", "rocm-smi"]);

    const mac: Run = () => Promise.resolve("Apple M3 Pro\n");
    expect(await detectGpu({ platform: "darwin", arch: "arm64", ramMb: 36_864, run: mac })).toEqual(
      {
        vendor: "apple",
        name: "Apple M3 Pro",
        vramMb: Math.round(36_864 * 0.67),
        unified: true,
      },
    );
  });

  it("looks for Ollama's model folder first", () => {
    expect(ollamaModelDirs({ OLLAMA_MODELS: "/data/models" }, "/home/me")).toEqual([
      "/data/models",
      "/home/me/.ollama/models",
      "/usr/share/ollama/.ollama/models",
      "/home/me",
    ]);
  });
});

describe("memory fit (F04-T17)", () => {
  const laptop = { vramGb: 6, ramGb: 16, unified: false };

  it("estimates memory as weights, cache and runtime", () => {
    expect(memoryNeedGb({ downloadGb: 5.3, paramsB: 8 })).toBe(6.5);
    expect(memoryNeedGb({ downloadGb: 14, paramsB: 20, activeB: 3.6 })).toBe(15.3);
  });

  it("sorts models on a 6 GB laptop GPU with 16 GB of RAM", () => {
    expect(fitFor(3.1, laptop)).toBe("well");
    expect(fitFor(6.5, laptop)).toBe("slow");
    expect(fitFor(15.3, laptop)).toBe("slow");
    expect(fitFor(20.3, laptop)).toBe("too_large");
  });

  it("uses RAM alone without a graphics card, and shared memory on a Mac", () => {
    expect(fitFor(3, { vramGb: 0, ramGb: 16, unified: false })).toBe("slow");
    expect(fitFor(11, { vramGb: 0, ramGb: 16, unified: false })).toBe("too_large");
    const mac = { vramGb: 24.1, ramGb: 36, unified: true };
    expect(fitFor(20.3, mac)).toBe("well");
    expect(fitFor(28, mac)).toBe("slow");
    expect(fitFor(40, mac)).toBe("too_large");
  });
});

describe("catalogue", () => {
  it("lists each model once, smallest first, with plausible numbers", () => {
    const ids = LOCAL_CATALOGUE.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9.-]+:[a-z0-9.-]+$/.test(id))).toBe(true);
    const sizes = LOCAL_CATALOGUE.map((m) => m.paramsB);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    for (const m of LOCAL_CATALOGUE) {
      expect(m.downloadGb).toBeGreaterThan(0);
      expect(m.contextK).toBeGreaterThanOrEqual(8);
    }
    expect(libraryUrl("gpt-oss:20b")).toBe("https://ollama.com/library/gpt-oss");
  });

  it("tiers catalogue models by class, and a failed check by its result", () => {
    expect(classTiers("small").pitches).toBe("weak");
    expect(classTiers("medium").pitches).toBe("supported");
    expect(classTiers("medium").script).toBe("weak");
    expect(classTiers("large").script).toBe("supported");
    expect(localTiers(20, "gpt-oss:20b").script).toBe("supported");
    expect(localTiers(4, "qwen3.5:4b").pitches).toBe("weak");
    expect(withCapability(classTiers("large"), "weak").pitches).toBe("weak");
    expect(withCapability(classTiers("large"), "ok").script).toBe("supported");
  });
});

describe("Ollama downloads (F04-T18)", () => {
  function streaming(lines: object[], status = 200) {
    const body = lines.map((l) => JSON.stringify(l)).join("\n");
    // Split mid-line to prove the parser buffers partial lines.
    const cut = Math.floor(body.length / 2);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode(body.slice(0, cut)));
        controller.enqueue(enc.encode(body.slice(cut)));
        controller.close();
      },
    });
    return (() => Promise.resolve(new Response(stream, { status }))) as unknown as typeof fetch;
  }

  it("sums progress across layers and finishes on success", async () => {
    const seen: PullProgress[] = [];
    await pullOllamaModel({
      baseUrl: "http://localhost:11434/",
      model: "granite4.2:3b",
      fetch: streaming([
        { status: "pulling manifest" },
        { status: "pulling a1", digest: "sha256:a1", total: 2_000, completed: 500 },
        { status: "pulling b2", digest: "sha256:b2", total: 1_000, completed: 1_000 },
        { status: "pulling a1", digest: "sha256:a1", total: 2_000, completed: 2_000 },
        { status: "verifying sha256 digest" },
        { status: "success" },
      ]),
      onProgress: (p) => seen.push(p),
    });
    expect(seen.map((p) => [p.completed, p.total])).toEqual([
      [0, 0],
      [500, 2_000],
      [1_500, 3_000],
      [3_000, 3_000],
      [3_000, 3_000],
      [3_000, 3_000],
    ]);
    expect(seen.at(-1)!.status).toBe("success");
  });

  it("turns Ollama's error line into PullError, and a cut stream into one too", async () => {
    await expect(
      pullOllamaModel({
        baseUrl: "http://x",
        model: "nope:1b",
        fetch: streaming([{ error: "pull model manifest: file does not exist" }]),
        onProgress: () => undefined,
      }),
    ).rejects.toThrow(new PullError("pull model manifest: file does not exist"));
    await expect(
      pullOllamaModel({
        baseUrl: "http://x",
        model: "a:1b",
        fetch: streaming([{ status: "pulling manifest" }]),
        onProgress: () => undefined,
      }),
    ).rejects.toThrow(/ended before/);
  });

  it("says how to start Ollama when it isn't running", async () => {
    const { fetch } = fakeFetch({ error: new TypeError("fetch failed") });
    await expect(
      pullOllamaModel({
        baseUrl: "http://localhost:11434",
        model: "a:1b",
        fetch,
        onProgress: () => undefined,
      }),
    ).rejects.toThrow(/isn't running/);
  });
});

describe("GPU hand-off (F04-T19)", () => {
  it("unloads every loaded model with keep_alive 0", async () => {
    const { fetch, calls } = fakeFetch(
      {
        json: {
          models: [
            { name: "gpt-oss:20b", model: "gpt-oss:20b", size_vram: 5e9 },
            { name: "granite4.2:3b", model: "granite4.2:3b" },
          ],
        },
      },
      { json: { done: true } },
      { json: { done: true } },
    );
    expect(await unloadOllamaModels({ baseUrl: "http://localhost:11434", fetch })).toEqual([
      "gpt-oss:20b",
      "granite4.2:3b",
    ]);
    expect(calls.slice(1).map((c) => c.body)).toEqual([
      { model: "gpt-oss:20b", keep_alive: 0 },
      { model: "granite4.2:3b", keep_alive: 0 },
    ]);
  });

  it("does nothing when Ollama isn't running", async () => {
    const { fetch } = fakeFetch({ error: new TypeError("fetch failed") });
    expect(await unloadOllamaModels({ baseUrl: "http://localhost:11434", fetch })).toEqual([]);
  });
});

describe("capability check (F04-T09)", () => {
  function scripted(
    outcomes: ("ok" | "repaired" | "invalid")[],
    code: (prompt: string) => string,
  ): LlmAdapter {
    let i = 0;
    return {
      generateStructured: (req: { messages: { content: string }[] }) => {
        const prompt = req.messages[0]!.content;
        if (prompt.includes("reference code")) {
          return Promise.resolve({
            data: { code: code(prompt) },
            usage: { inputTokens: 7000, outputTokens: 10 },
            model: "m",
            repaired: false,
          });
        }
        const outcome = outcomes[i++];
        if (outcome === "invalid") return Promise.reject(new SchemaError("bad", "ollama"));
        return Promise.resolve({
          data: { title: "t", stops: ["a", "b", "c"] },
          usage: { inputTokens: 50, outputTokens: 100 },
          model: "m",
          repaired: outcome === "repaired",
        } as StructuredResult<unknown>);
      },
    } as unknown as LlmAdapter;
  }
  const echo = (prompt: string) => prompt.match(/ORBIT-\d{4}/)![0];

  it("marks a model that misses the format two times out of three as weak", async () => {
    const result = await checkModel(scripted(["ok", "invalid", "repaired"], echo), "m");
    expect(result).toMatchObject({ jsonPasses: 1, jsonTries: 3, contextOk: true, verdict: "weak" });
  });

  it("passes a model that follows the format and keeps the long context", async () => {
    const result = await checkModel(scripted(["ok", "ok", "repaired"], echo), "m");
    expect(result).toMatchObject({ jsonPasses: 2, contextOk: true, verdict: "ok" });
    expect(result.tokensPerSec).toBeGreaterThan(0);
  });

  it("fails a model that loses the start of a long prompt", async () => {
    const result = await checkModel(
      scripted(["ok", "ok", "ok"], () => "ORBIT-0000"),
      "m",
    );
    expect(result).toMatchObject({ contextOk: false, verdict: "weak" });
  });

  it("builds a prompt of about 7,000 tokens with the code at the start", () => {
    const prompt = longPrompt("ORBIT-1234");
    expect(prompt.startsWith("The reference code for this document is ORBIT-1234.")).toBe(true);
    // Roughly four characters a token.
    expect(prompt.length / 4).toBeGreaterThan(6_000);
    expect(prompt.length / 4).toBeLessThan(8_000);
  });

  it("runs against a real adapter shape", async () => {
    const { fetch } = fakeFetch(
      ...Array.from({ length: 3 }, () => ({
        json: {
          model: "granite4.2:3b",
          message: { content: '{"title":"Salt","stops":["Rivers","Rocks","Evaporation"]}' },
          done_reason: "stop",
          prompt_eval_count: 40,
          eval_count: 30,
        },
      })),
      {
        json: {
          model: "granite4.2:3b",
          message: { content: '{"code":"wrong"}' },
          done_reason: "stop",
          prompt_eval_count: 7000,
          eval_count: 8,
        },
      },
    );
    const result = await checkModel(createAdapter("ollama", { fetch }), "granite4.2:3b");
    expect(result).toMatchObject({ jsonPasses: 3, contextOk: false, verdict: "weak" });
  });
});

describe("deleting an Ollama model", () => {
  /** A stand-in Ollama with one model, recording the calls it gets. */
  function ollama(installed: string[]) {
    const calls: string[] = [];
    const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
      const path = new URL(input instanceof Request ? input.url : input.toString()).pathname;
      calls.push(`${init?.method ?? "GET"} ${path} ${typeof init?.body === "string" ? init.body : ""}`.trim()); // prettier-ignore
      if (path === "/api/tags")
        return Promise.resolve(Response.json({ models: installed.map((name) => ({ name, size: 4.7e9 })) })); // prettier-ignore
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as typeof globalThis.fetch;
    return { fetch: fetcher, calls };
  }

  it("unloads it, deletes it and returns what it took on disk", async () => {
    const { fetch, calls } = ollama(["qwen3:8b"]);
    await expect(deleteOllamaModel({ baseUrl: "http://x/", model: "qwen3:8b", fetch })).resolves.toBe(4.7e9); // prettier-ignore
    expect(calls).toEqual([
      "GET /api/tags",
      'POST /api/generate {"model":"qwen3:8b","keep_alive":0}',
      'DELETE /api/delete {"model":"qwen3:8b"}',
    ]);
  });

  it("does nothing for a model that isn't installed, and explains when Ollama is down", async () => {
    const { fetch, calls } = ollama(["qwen3:8b"]);
    await expect(deleteOllamaModel({ baseUrl: "http://x", model: "gone:1b", fetch })).resolves.toBe(0); // prettier-ignore
    expect(calls).toEqual(["GET /api/tags"]);
    const down = fakeFetch({ error: new TypeError("fetch failed") });
    await expect(deleteOllamaModel({ baseUrl: "http://x", model: "a:1b", fetch: down.fetch })).rejects.toThrow(/isn't running/); // prettier-ignore
  });
});
