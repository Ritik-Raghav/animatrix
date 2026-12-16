import { lookup } from "node:dns/promises";
import { get as httpGet, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";
import { sourceUrl } from "@animatrix/shared";
import { Parser } from "htmlparser2";
import ipaddr from "ipaddr.js";

function checkAddress(address: string) {
  const ip = ipaddr.parse(address);
  if (ip.range() !== "unicast" || (ip.kind() === "ipv6" && !ip.match(ipaddr.parse("2000::"), 3)))
    throw Error("Non-public address");
}
async function requestPage(url: URL, signal: AbortSignal) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true });
  addresses.forEach((a) => checkAddress(a.address));
  const target = addresses[0]!;
  const get = url.protocol === "https:" ? httpsGet : httpGet;
  // Pin this connection to the checked address. Keep the hostname for TLS and Host.
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        agent: false,
        signal,
        family: target.family,
        lookup: (_name, _options, cb) => cb(null, target.address, target.family),
      },
      resolve,
    ).on("error", reject);
  });
}

export async function fetchSource(link: string, parent: AbortSignal, request = requestPage) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(10000)]);
  for (let hop = 0; hop <= 4; hop++) {
    const url = new URL(sourceUrl.parse(link));
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host)) checkAddress(host);
    const res = await Promise.race([
      request(url, signal),
      new Promise<never>((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("Source request expired")), {
          once: true,
        }),
      ),
    ]);
    try {
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        link = new URL(res.headers.location, url).href;
        continue;
      }
      const mime = res.headers["content-type"]?.split(";")[0]?.trim();
      if (status !== 200 || (mime !== "text/html" && mime !== "text/plain"))
        throw Error("Unreadable page");
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of res) {
        if (!Buffer.isBuffer(chunk)) throw Error("Bad response");
        size += chunk.length;
        if (size > 2000000) throw Error("Page too large");
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString("utf8");
      const parts: string[] = [];
      const hidden = new Set(["script", "style", "noscript", "template", "svg", "head"]);
      let depth = 0;
      if (mime === "text/html") {
        new Parser({
          onopentag(name) {
            if (hidden.has(name)) depth++;
          },
          onclosetag(name) {
            if (hidden.has(name)) depth--;
          },
          ontext(text) {
            if (!depth) parts.push(text);
          },
        }).end(body);
      } else parts.push(body);
      const text = parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 24000);
      if (!text) throw Error("Empty page");
      return { source: url.href, text };
    } finally {
      res.destroy();
    }
  }
  throw Error("Too many redirects");
}

// Compare consecutive words in order. Keep numeric values exact.
export function matchesQuote(text: string, quote: string) {
  const words = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+(?:[.,]\d+)?/gu) ?? [];
  const wanted = words(quote),
    all = words(text);
  if (wanted.length < 4) return false;
  const allowed = Math.floor(wanted.length * 0.15);
  for (let i = 0; i <= all.length - wanted.length; i++) {
    let misses = 0;
    for (const [j, w] of wanted.entries()) {
      const actual = all[i + j]!;
      if (actual === w) continue;
      if (/\d/.test(w + actual) || ++misses > allowed) {
        misses = allowed + 1;
        break;
      }
    }
    if (misses <= allowed) return true;
  }
  return false;
}
