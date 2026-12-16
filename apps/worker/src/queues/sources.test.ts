import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { expect, it } from "vitest";
import { fetchSource, matchesQuote } from "./sources";
import { sourceUrl } from "@animatrix/shared";

it.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "[::1]", "[::ffff:127.0.0.1]", "2130706433"])(
  "F09-T02: blocks %s directly and after redirects",
  async (host) => {
    const link = "http://" + host + "/";
    const signal = new AbortController().signal;
    await expect(fetchSource(link, signal)).rejects.toThrow("Non-public");
    await expect(
      fetchSource("https://example.org", signal, () => {
        const response = new IncomingMessage(new Socket());
        response.statusCode = 302;
        response.headers.location = link;
        return Promise.resolve(response);
      }),
    ).rejects.toThrow("Non-public");
  },
);
it("F09-T02: rejects malformed URLs and credentials", () => {
  for (const u of ["hello", "file:///tmp", "https://user@example.org", "http://example.org:3000"])
    expect(sourceUrl.safeParse(u).success).toBe(false);
});
it("F09-T04: allows minor wording differences but checks order and numbers", () => {
  const text = "The Sun is about 150 million kilometres from Earth.";
  expect(matchesQuote(text, "The Sun is roughly 150 million kilometres from Earth")).toBe(true);
  expect(matchesQuote(text, "The Sun is about 160 million kilometres from Earth")).toBe(false);
  expect(matchesQuote(text, "Earth from kilometres million 150 about is Sun the")).toBe(false);
});
