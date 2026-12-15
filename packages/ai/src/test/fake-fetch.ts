/**
 * A recording fetch for adapter tests (F04-T01): each call takes the next canned response and
 * keeps the request, so tests can check exactly what each provider was sent.
 */
export interface Recorded {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

export type Canned =
  { status?: number; json: unknown; headers?: Record<string, string> } | { error: Error };

export function fakeFetch(...responses: Canned[]) {
  const calls: Recorded[] = [];
  const queue = [...responses];
  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const text = typeof init?.body === "string" ? init.body : await request.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
    calls.push({ url: request.url, method: request.method, headers: request.headers, body });
    const next = queue.shift();
    if (!next) throw new Error(`Unexpected request to ${request.url}`);
    if ("error" in next) throw next.error;
    return new Response(JSON.stringify(next.json), {
      status: next.status ?? 200,
      headers: { "content-type": "application/json", ...next.headers },
    });
  };
  return { fetch: fetcher, calls };
}
