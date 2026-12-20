import { errorFromStatus, ProviderUnavailable } from "../errors";
import { START_HINT } from "../adapters/shared";

/*
 * Ollama operations beyond chat (docs.ollama.com/api): downloading a model with progress and
 * freeing the GPU. Both talk to Ollama's native API.
 */

export interface PullProgress {
  /** Ollama's own status line, for example "pulling manifest" or "success". */
  status: string;
  /** Bytes so far and in total, summed across every layer seen so far. */
  completed: number;
  total: number;
}

export class PullError extends Error {
  override name = "PullError";
}

function unreachable(origin: string): ProviderUnavailable {
  return new ProviderUnavailable(`Ollama isn't running at ${origin}.`, "ollama", START_HINT.ollama);
}

/**
 * Pulls a model, calling `onProgress` for each line of Ollama's streamed status. Aborting the
 * signal stops the download; Ollama keeps the layers it already has for the next pull.
 */
export async function pullOllamaModel(options: {
  baseUrl: string;
  model: string;
  onProgress: (progress: PullProgress) => void;
  signal?: AbortSignal;
  fetch?: typeof fetch;
}): Promise<void> {
  const origin = options.baseUrl.replace(/\/+$/, "");
  let res: Response;
  try {
    res = await (options.fetch ?? fetch)(`${origin}/api/pull`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: options.model, stream: true }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw unreachable(origin);
  }
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let message = text || `Ollama returned ${res.status}.`;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? message;
    } catch {
      // keep the raw text
    }
    throw errorFromStatus(res.status, message, "ollama");
  }

  const layers = new Map<string, { completed: number; total: number }>();
  let buffer = "";
  let done = false;
  const decoder = new TextDecoder();
  const handle = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as {
      status?: string;
      error?: string;
      digest?: string;
      total?: number;
      completed?: number;
    };
    if (event.error) throw new PullError(event.error);
    if (event.digest && event.total) {
      layers.set(event.digest, { total: event.total, completed: event.completed ?? 0 });
    }
    let completed = 0;
    let total = 0;
    for (const layer of layers.values()) {
      completed += layer.completed;
      total += layer.total;
    }
    const status = event.status ?? "";
    if (status === "success") done = true;
    options.onProgress({ status, completed, total });
  };
  for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) handle(line);
  }
  handle(buffer);
  if (!done) throw new PullError("The download ended before Ollama reported success.");
}

/**
 * Frees the GPU before a voice or render job (F04-T19): every model Ollama has loaded is
 * unloaded with `keep_alive: 0`. Returns the models it unloaded. Ollama not running is fine.
 */
export async function unloadOllamaModels(options: { baseUrl: string; fetch?: typeof fetch }) {
  const origin = options.baseUrl.replace(/\/+$/, "");
  const fetcher = options.fetch ?? fetch;
  let loaded: string[];
  try {
    const res = await fetcher(`${origin}/api/ps`, { signal: AbortSignal.timeout(3_000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { models?: { model?: string; name?: string }[] };
    loaded = (body.models ?? []).map((m) => m.model ?? m.name ?? "").filter(Boolean);
  } catch {
    return [];
  }
  await Promise.all(
    loaded.map((model) =>
      fetcher(`${origin}/api/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, keep_alive: 0 }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined),
    ),
  );
  return loaded;
}

/**
 * Deletes a downloaded model from Ollama (DELETE /api/delete), unloading it from the GPU first.
 * Returns the bytes it took on disk, as Ollama listed them, or 0 when it wasn't installed.
 * Layers another model shares stay on disk, so the space freed can be a little less.
 */
export async function deleteOllamaModel(options: {
  baseUrl: string;
  model: string;
  fetch?: typeof fetch;
}): Promise<number> {
  const origin = options.baseUrl.replace(/\/+$/, "");
  const fetcher = options.fetch ?? fetch;
  let size: number;
  try {
    const res = await fetcher(`${origin}/api/tags`, { signal: AbortSignal.timeout(5_000) });
    const body = (await res.json()) as { models?: { model?: string; name?: string; size?: number }[] }; // prettier-ignore
    const found = (body.models ?? []).find((m) => (m.model ?? m.name) === options.model);
    if (!found) return 0;
    size = found.size ?? 0;
  } catch {
    throw unreachable(origin);
  }
  await fetcher(`${origin}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: options.model, keep_alive: 0 }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
  let res: Response;
  try {
    res = await fetcher(`${origin}/api/delete`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: options.model }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw unreachable(origin);
  }
  if (res.status === 404) return 0;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text || `Ollama returned ${res.status}.`;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? message;
    } catch {
      // keep the raw text
    }
    throw errorFromStatus(res.status, message, "ollama");
  }
  return size;
}
