import { it, expect } from "vitest";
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
  job: "Ask",
  visual: "Star",
  transition: false,
  facts: [1],
  opens: "",
  closes: "",
  surprise: true,
};
const body = { ...base, id: "two", section: "Heat", text: "The sun is very hot. ".repeat(15) };
const ctx: ScriptContext = {
  settings: scriptSettings({}),
  format: "short",
  researchVersion: "current",
  facts: [
    {
      claim: "Heat",
      value: "",
      confidence: "high",
      verifiedBy: "user",
      source: "https://example.org",
      disputed: false,
      quote: "The sun is hot",
    },
  ],
};
function check(lines: ScriptLine[], context = ctx) {
  return lintScript({ researchVersion: "current", lines }, context);
}
it.each<[string, Partial<ScriptLine>]>([
  ["hook", { text: "Words ".repeat(13) }],
  ["cold", { text: "Words ".repeat(40) }],
  ["gap", { text: "Words ".repeat(120) }],
  ["names", { text: "Joe Smith, Ann Jones, Jane Brown." }],
  ["number", { text: "It is 30." }],
  ["unit", { text: "Thirty km." }],
  ["year", { text: "1999 was hot." }],
  ["sentence", { text: "Words ".repeat(26) }],
  ["fact", { facts: [7] }],
  ["empty", { visual: "" }],
  ["loop", { opens: "light" }],
  ["close", { closes: "light" }],
])("F12-T01: %s has a passing and failing example", (rule, patch) => {
  expect(check([base, body])).toEqual([]);
  expect(check([{ ...base, ...patch }, body]).map((f) => f.id)).toContain("one-" + rule);
});
it("F12-T01: duration, citations, and matched setups", () => {
  expect(check([base]).some((f) => f.id === "one-length")).toBe(true);
  expect(
    check([
      { ...base, opens: "Heat" },
      { ...body, closes: "heat" },
    ]),
  ).toEqual([]);
  expect(check([base, body], { ...ctx, facts: [] }).some((f) => f.id === "two-fact")).toBe(true);
});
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
it("F12-T03: variant checks respect the workspace dictionary", () => {
  const lines = [{ ...base, text: "color center colour centre" }, body];
  expect(check(lines).map((f) => f.word)).toEqual(["color", "center"]);
  expect(
    check(lines, { ...ctx, settings: scriptSettings({ spellingVariant: "american" }) }).map(
      (f) => f.word,
    ),
  ).toEqual(["colour", "centre"]);
  expect(
    check(lines, { ...ctx, settings: scriptSettings({ dictionary: ["color"] }) }).map(
      (f) => f.word,
    ),
  ).toEqual(["center"]);
});
it("F12-T04: numbers and units should sound natural", () => {
  expect(check([{ ...base, text: "384,400 km" }, body]).map((f) => f.id)).toEqual([
    "one-number",
    "one-unit",
  ]);
  expect(check([{ ...base, text: "three hundred eighty-four thousand kilometres" }, body])).toEqual(
    [],
  );
});
it("F12-T08: inserting a line leaves earlier IDs intact", () => {
  expect(insertScriptLine([base, body], 0, "new").map((l) => l.id)).toEqual(["one", "new", "two"]);
});
