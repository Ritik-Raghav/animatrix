import { describe, expect, it } from "vitest";
import { apiEnvSchema, EnvError, parseEnv } from "./env";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  REDIS_URL: "redis://localhost:6379",
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv(apiEnvSchema, valid);
    expect(env.API_PORT).toBe(4000);
    expect(env.ANIMATRIX_MODE).toBe("full");
    expect(env.TRUST_PROXY).toBe(false);
  });

  it("coerces the port and the proxy flag", () => {
    const env = parseEnv(apiEnvSchema, { ...valid, API_PORT: "8080", TRUST_PROXY: "true" });
    expect(env.API_PORT).toBe(8080);
    expect(env.TRUST_PROXY).toBe(true);
  });

  it("lists every invalid variable in one error", () => {
    try {
      parseEnv(apiEnvSchema, { DATABASE_URL: "mysql://x", API_PORT: "99999" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvError);
      const issues = (err as EnvError).issues.join("\n");
      expect(issues).toContain("DATABASE_URL");
      expect(issues).toContain("REDIS_URL");
      expect(issues).toContain("API_PORT");
    }
  });
});
