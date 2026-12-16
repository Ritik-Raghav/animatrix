import { describe, expect, it } from "vitest";
import { scriptSettingsSchema, type ScriptContent } from "./script";
import { lintScript, lintScriptReport, numberRuns, YEAR_OPENER } from "./script-lint";

/*
 * The self-test of video-studio's tools/script_lint.py, ported: the same good and bad samples
 * (in the Playbook's script format), the same expected checks and the same helper spot checks.
 */

const GOOD = `# Good
**Promise:** A tunnel through the Earth takes thirty-eight minutes.

## 0 · Cold open
**s01** If you jumped into a hole through the Earth, you'd come out the other side in thirty-eight minutes.
*Visual:* A tiny figure steps off the rim of a glowing tunnel and drops through the planet's layers.
*Job:* surprise

**s02** That's less time than a football match.
*Visual:* A stadium clock races beside the falling figure, still in the first half when it pops out.
*Job:* stakes

**s03** And a tunnel to the next town would take almost exactly as long. By the end, you'll see why.
*Visual:* A short shallow tunnel appears beside the long one; two falling figures land together. Then a one-second title card.
*Job:* surprise, promise

## 1 · The fall
**s04** You start slowly, then faster and faster.
*Visual:* The figure accelerates down the tunnel, speed streaks stretching out behind it.
*Job:* answer

**s05** At the centre, you're moving at about twenty-eight thousand kilometres an hour, as fast as the space station.
*Visual:* The International Space Station slides in alongside the falling figure, matching its speed.
*Job:* surprise

**s06** But then gravity starts pulling you back. So why don't you stop at the centre?
*Visual:* The gravity arrows flip direction as the figure passes the core, and its streaks shorten.
*Job:* question

## 2 · Ending
**s07** You'd swing back and forth through the planet forever, like a pendulum.
*Visual:* The camera pulls back as the figure's path traces a glowing line through the planet, again and again.
*Job:* payoff
`;

const BAD = `# Bad
## 0 · Cold open
**s01** On a quiet evening in eighteen sixty-five, the physicist James Clerk Maxwell sat down at his desk.
*Visual:* \`1865\` \`LONDON\`
*Job:* answer

**s02** In this video, we're going to look at what he found, and it is called electromagnetism.
*Job:* wonder

**s03** In eighteen eighty-seven, Michelson and Morley split a beam of light into two halves, sent the halves off at right angles along heavy stone arms floating in mercury, and then brought them back together again to compare them.
*Visual:* The beam splits along both arms of the instrument, bounces off the far mirrors and recombines into stripes.
*Job:* surprise

## 1 · Act
**s04** The speed came out at three hundred thousand kilometres a second.
*Visual:* A speed readout spins up and settles on the measured value, glowing amber over the stripes.

**s05** Poincaré and Einstein were puzzled about it for many years afterwards.
*Visual:* A row of old laboratory benches gathers dust as the calendar on the wall flips its pages.
*Job:* answer

## 2 · Act two
**s06** The answer was hiding in plain sight all along.
*Visual:* The stripes from the experiment slide apart to reveal a glowing clock hidden behind them.
*Job:* surprise

## 3 · Ending
**s07** And that changed everything.
*Visual:* The clock face fills the frame and its hands slowly stop, then the camera drifts away.
*Job:* payoff
`;

/** The Playbook's script format: **sNN** lines with *Visual:* and *Job:*, sections and a Promise. */
function parse(md: string): ScriptContent & { promise?: string } {
  const lines: ScriptContent["lines"] = [];
  let section = "";
  let promise: string | undefined;
  let field: "visual" | null = null;
  for (const raw of md.split("\n")) {
    const s = raw.trim();
    if (raw.startsWith("## ")) {
      section = raw.slice(3).trim();
      field = null;
      continue;
    }
    const p = /^\*\*(?:Title )?Promise:\*\*\s*(.+)/.exec(s);
    if (!section && p) promise = p[1]!.trim();
    const m = /^\*\*(s\d+)\*\* (.+)/.exec(raw);
    if (m) {
      lines.push({
        id: `00000000-0000-4000-8000-0000000000${m[1]!.slice(1).padStart(2, "0")}`,
        section,
        text: m[2]!.replace(/[*_]/g, "").trim(),
        visual: "",
        job: "",
        facts: [],
        transition: false,
        surprise: false,
        opens: "",
        closes: "",
      });
      field = null;
      continue;
    }
    const line = lines.at(-1);
    if (!line || !s) {
      field = null;
      continue;
    }
    const v = /^\*Visual:\*\s*(.*)/.exec(s);
    if (v) {
      line.visual = v[1]!;
      field = "visual";
      continue;
    }
    const j = /^\*Job:\*\s*(.*)/.exec(s);
    if (j) {
      line.job = j[1]!;
      field = null;
      continue;
    }
    if (field === "visual") line.visual += " " + s;
  }
  return {
    researchVersion: "00000000-0000-4000-8000-000000000000",
    lines,
    ...(promise ? { promise } : {}),
  };
}

const settings = scriptSettingsSchema.parse({});

describe("script_lint, ported (PLAYBOOK section 12)", () => {
  it("raises nothing on the good sample", () => {
    expect(lintScript(parse(GOOD), { settings, format: "explainer", checkLength: false })).toEqual(
      [],
    );
  });

  it("fires every check on the bad sample", () => {
    const codes = new Set(
      lintScript(parse(BAD), {
        settings: { ...settings, wordsPerMinute: 40 },
        format: "explainer",
        checkLength: false,
      }).map((f) => f.code),
    );
    for (const code of [
      "HOOK-LATE",
      "HOOK-HISTORY",
      "HOOK-NAMES",
      "HOOK-DEFINITION",
      "HOOK-LONG",
      "THROAT-CLEAR",
      "YEAR-OPENER",
      "LONG-SENTENCE",
      "MULTI-NUMBER",
      "BARE-NUMBER",
      "NO-VISUAL",
      "NO-JOB",
      "BAD-JOB",
      "NO-PROMISE",
      "SURPRISE-GAP",
      "LABELS",
      "LABEL-ONLY",
      "OPEN-LOOP",
      "NAMES-EARLY",
    ])
      // prettier-ignore
      expect(codes, code).toContain(code);
  });

  it("fails the 30-second good sample on the 10–14 minute rule", () => {
    const { findings, stats } = lintScriptReport(parse(GOOD), { settings, format: "explainer" });
    expect(findings.map((f) => f.code)).toEqual(["TOO-SHORT"]);
    expect(findings[0]!.severity).toBe("error");
    expect(stats.final).toBeGreaterThan(20);
  });

  it("counts numbers the way script_lint does", () => {
    for (const [s, n] of [
      ["Two and a half million years for us.", 1],
      ["At ninety per cent, twenty-six minutes.", 2],
      ["A hundred and thirty million light years away.", 1],
      ["It's one of the fastest.", 0],
      ["They reached Earth just one point seven seconds apart.", 1],
    ] as const)
      expect(numberRuns(s).length, s).toBe(n);
  });

  it("spots a sentence that opens with a year", () => {
    for (const [s, y] of [
      ["in nineteen oh five, einstein", true],
      ["in twenty seventeen, two stars", true],
      ["in twenty minutes you'd be there", false],
      ["in 1887 they built it", true],
    ] as const)
      expect(YEAR_OPENER.test(s), s).toBe(y);
  });

  it("reports unknown words as spelling warnings, with the word to add", () => {
    const findings = lintScript(parse(GOOD), {
      settings,
      format: "explainer",
      checkLength: false,
      misspelled: ["thirty-eight", "kilometres"],
    });
    expect(findings).toContainEqual(
      expect.objectContaining({ code: "SPELLING", severity: "warning", word: "kilometres" }),
    );
  });
});
