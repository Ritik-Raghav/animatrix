import { expect, it } from "vitest";
import {
  insertScriptLine,
  lintScript,
  scriptSettings,
  type ScriptContext,
  type ScriptLine,
} from "./script";

const base: ScriptLine = {
  id: "one",
  text: "Why does the sun shine?",
  section: "Hook",
  job: "surprise, question",
  visual: "A star flares up as the camera rushes towards its blazing surface.",
  transition: false,
  facts: [1],
  opens: "",
  closes: "",
  surprise: true,
};
const body = {
  ...base,
  id: "two",
  section: "Heat",
  job: "answer",
  text: "The sun is very hot. ".repeat(15),
};
const ctx: ScriptContext = { settings: scriptSettings({}), format: "short" };
const check = (lines: ScriptLine[], context = ctx) =>
  lintScript({ researchVersion: "00000000-0000-4000-8000-000000000000", lines }, context);

it("F12-T02: deterministic checks under 200 ms for 2,500 words", () => {
  const lines = Array.from({ length: 100 }, (_, i) => ({
    ...body,
    id: String(i),
    text: "The sun is very hot. ".repeat(5),
  }));
  const start = performance.now();
  const result = check(lines);
  expect(performance.now() - start).toBeLessThan(200);
  expect(check(lines)).toEqual(result);
});

it("F12-T03: spelling findings respect the workspace dictionary", () => {
  const lines = [{ ...base, text: "Color and centre." }, body];
  const words = (c: ScriptContext) =>
    check(lines, c)
      .filter((f) => f.code === "SPELLING")
      .map((f) => f.word);
  expect(words({ ...ctx, misspelled: ["color"] })).toEqual(["color"]);
  expect(
    words({ ...ctx, misspelled: ["color"], settings: scriptSettings({ dictionary: ["color"] }) }),
  ).toEqual([]);
});

it("F12-T08: inserting a line leaves earlier IDs intact", () => {
  expect(insertScriptLine([base, body], 0, "new").map((l) => l.id)).toEqual(["one", "new", "two"]);
});
