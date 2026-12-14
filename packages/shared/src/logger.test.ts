import { Writable } from "node:stream";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { REDACT_PATHS } from "./logger";

describe("log redaction (F04-T05)", () => {
  it("never writes secrets", () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(chunk.toString());
        cb();
      },
    });
    const logger = pino({ redact: { paths: REDACT_PATHS, censor: "[redacted]" } }, sink);
    logger.info({
      provider: { apiKey: "sk-live-123456" },
      user: { password: "hunter2" },
      req: { headers: { authorization: "Bearer abc", cookie: "sid=xyz" } },
    });
    const out = lines.join("");
    for (const secret of ["sk-live-123456", "hunter2", "Bearer abc", "sid=xyz"]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("[redacted]");
  });
});
