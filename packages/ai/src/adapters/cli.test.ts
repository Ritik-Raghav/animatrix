import { readFile, stat } from "node:fs/promises";
import { CLI_PROVIDERS } from "@animatrix/shared";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { AuthError, BadRequest, RateLimitError, SchemaError } from "../errors";
import { LLM_REGISTRY } from "../registry";
import { cliEnvironment, createCliAdapter, type CliRunner } from "./cli";

const ok = (stdout = "", stderr = "") => ({ code: 0, stdout, stderr });
const login = {
  claudeCode: ok(
    JSON.stringify({
      loggedIn: true,
      authMethod: "claude.ai",
      apiProvider: "firstParty",
      email: "private@example.com",
    }),
  ),
  codex: ok("", "Logged in using ChatGPT"),
  antigravity: ok(),
};
const answer = { name: "Tides" };
const usage = { input_tokens: 12, output_tokens: 3 };
const outputs = {
  claudeCode: JSON.stringify({ is_error: false, structured_output: answer, usage }),
  codex: [
    { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(answer) } },
    { type: "turn.completed", usage },
  ]
    .map((e) => JSON.stringify(e))
    .join("\n"),
  antigravity: JSON.stringify({
    event: "result",
    result: { status: "SUCCESS", structured_output: answer, usage },
  }),
};
const schema = z.object({ name: z.string() });
const prompt = "Why tides? $(echo test)\n--model something";

describe("account sign-in", () => {
  it.each(["claudeCode", "codex"] as const)(
    "F09-T06: %s enables search only for discovery and requires a search event",
    async (provider) => {
      const url = "https://example.org/science";
      let searched = true;
      const run: CliRunner = (_bin, args, input) => {
        if (!input) return Promise.resolve(login[provider]);
        const claude = provider === "claudeCode";
        if (claude) {
          expect(args[args.indexOf("--tools") + 1]).toBe("WebSearch");
          expect(args).toContain("--safe-mode");
        } else {
          expect(args).toContain('web_search="live"');
          expect(args).toContain("read-only");
        }
        const events = claude
          ? [
              {
                type: "assistant",
                message: { content: [{ type: "tool_use", name: "WebSearch" }] },
              },
              { type: "result", result: url, usage },
            ]
          : [
              { type: "item.completed", item: { type: "web_search" } },
              { type: "item.completed", item: { type: "agent_message", text: url } },
              { type: "turn.completed", usage },
            ];
        return Promise.resolve(
          ok(
            events
              .slice(searched ? 0 : 1)
              .map((e) => JSON.stringify(e))
              .join("\n"),
          ),
        );
      };
      const adapter = createCliAdapter(provider, {}, run);
      const req = {
        model: LLM_REGISTRY[provider].defaultModel!,
        webSearch: true,
        messages: [{ role: "user" as const, content: prompt }],
      };
      expect((await adapter.generateText(req)).sourceUrls).toEqual([url]);
      searched = false;
      await expect(adapter.generateText(req)).rejects.toThrow(/didn’t run a web search/);
    },
  );
  for (const provider of CLI_PROVIDERS) {
    it(`F04-T21: ${provider} validates sign-in, isolates the prompt and parses structured results`, async () => {
      const model = LLM_REGISTRY[provider].defaultModel!;
      const calls: string[][] = [];
      let folder = "";
      const run: CliRunner = async (_bin, args, input, cwd) => {
        calls.push(args);
        if (!input) return login[provider];
        folder = cwd;
        expect(input).toContain("Why tides?");
        expect(args.join(" ")).not.toContain("Why tides?");
        if (provider === "claudeCode") {
          expect(args).toContain("--safe-mode");
          expect(args[args.indexOf("--tools") + 1]).toBe("");
        }
        if (provider === "codex") {
          expect(args).toContain("read-only");
          expect(args).toContain("--ignore-user-config");
          expect(args).toContain('web_search="disabled"');
          expect(await readFile(cwd + "/response.json", "utf8")).toContain("name");
        }
        if (provider === "antigravity") expect(args).toContain("--sandbox");
        return ok(outputs[provider]);
      };
      const adapter = createCliAdapter(provider, {}, run);
      const report = await adapter.testConnection();
      expect(JSON.stringify(report)).not.toContain("private@example.com");
      expect(report.models.map((m) => m.id)).toContain(model);
      expect(calls).toHaveLength(1);
      const result = await adapter.generateStructured(
        { model, messages: [{ role: "user", content: prompt }] },
        schema,
      );
      expect(result).toMatchObject({
        model,
        data: answer,
        usage: { inputTokens: 12, outputTokens: 3 },
      });
      expect(calls).toHaveLength(3);
      await expect(stat(folder)).rejects.toMatchObject({ code: "ENOENT" });
    });
    it(`F04-T21: ${provider} refuses missing or API sign-in`, async () => {
      const run: CliRunner = () =>
        Promise.resolve({
          code: provider === "antigravity" ? 1 : 0,
          stdout: '{"authMethod":"apiKey","loggedIn":true}',
          stderr: "Logged in using an API key",
        });
      await expect(createCliAdapter(provider, {}, run).testConnection()).rejects.toBeInstanceOf(
        AuthError,
      );
    });
  }
  it("F04-T21: only fixed model aliases may reach the CLI", async () => {
    const adapter = createCliAdapter("claudeCode", {}, () => {
      throw Error("must never run");
    });
    await expect(
      adapter.generateStructured({ model: "--help", messages: [] }, schema),
    ).rejects.toBeInstanceOf(BadRequest);
    expect(Object.keys(cliEnvironment())).not.toEqual(
      expect.arrayContaining(["ANTHROPIC_API_KEY"]),
    );
    expect(
      Object.keys(cliEnvironment()).some((k) => /TOKEN|API_KEY|DATABASE_URL|KEK/.test(k)),
    ).toBe(false);
  });
  it("F04-T21: usage limits and malformed results are reported without leaking diagnostics", async () => {
    let response = { code: 1, stdout: "", stderr: "usage limit private@example.com" };
    const adapter = createCliAdapter("claudeCode", {}, (_bin, _args, input) =>
      Promise.resolve(input ? response : login.claudeCode),
    );
    const generate = () =>
      adapter.generateStructured(
        { model: "sonnet", messages: [{ role: "user", content: "topic" }] },
        schema,
      );
    await expect(generate()).rejects.toBeInstanceOf(RateLimitError);
    await expect(generate()).rejects.not.toThrow(/private@example/);
    response = ok(JSON.stringify({ result: "{}" }));
    await expect(generate()).rejects.toBeInstanceOf(SchemaError);
  });
});
