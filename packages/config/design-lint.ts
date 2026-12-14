/**
 * Design lint: fails the build when the interface drifts towards generic "AI slop" or away from
 * DESIGN.md. It reads source files, so it catches problems before anything renders; the rendered
 * audit (e2e/design-audit.ts) checks what actually reaches the screen.
 *
 *   bun run lint:design             scan apps/web
 *   bun run lint:design --self-test check every rule against good and bad samples, then scan
 *
 * Allow a justified exception on the same line or the line above:
 *   // design-lint-allow pill: status dots are circles
 * or for a whole file, in its first 15 lines:
 *   // design-lint-allow-file literal-colour: this preview depicts the themes themselves
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

interface Rule {
  id: string;
  /** DESIGN.md section the rule enforces. */
  section: string;
  message: string;
  pattern: RegExp;
  /** Only these files (relative path). */
  files?: RegExp;
  /** Never these files: places where the rule doesn't apply by design. */
  exempt?: RegExp;
  /** Extra check on a match. Return false to ignore it. */
  accept?: (match: RegExpExecArray, line: string) => boolean;
  samples: { bad: string[]; good: string[] };
}

/** Artwork inside frames, the logo, and the token file legitimately hold raw colours and gradients. */
const ART = /(\/artwork\/|components\/brand\/|styles\/tokens\.css$)/;
const TSX = /\.tsx$/;

const RULES: Rule[] = [
  {
    id: "gradient",
    section: "3",
    message: "Gradients belong to artwork inside frames, not the interface.",
    pattern: /\bbg-(?:gradient|linear|radial|conic)-|\b(?:linear|radial|conic)-gradient\(/,
    exempt: ART,
    samples: {
      bad: ['className="bg-gradient-to-r from-a to-b"', "background: linear-gradient(red, blue);"],
      good: ['className="bg-panel"'],
    },
  },
  {
    id: "glow",
    section: "3",
    message: "No glows, blurred blobs or text shadows.",
    pattern: /\bblur-(?:xs|sm|md|lg|xl|2xl|3xl)\b|\bdrop-shadow\b|\btext-shadow\b|filter:\s*blur/,
    exempt: ART,
    samples: {
      bad: ['className="blur-3xl"', "text-shadow: 0 0 8px"],
      good: ['className="opacity-50"'],
    },
  },
  {
    id: "glass",
    section: "14",
    message: "No glass panels (backdrop blur).",
    pattern: /\bbackdrop-(?:blur|filter|brightness|saturate)\b|backdrop-filter:/,
    samples: { bad: ['className="backdrop-blur-md"'], good: ['className="bg-bg"'] },
  },
  {
    id: "literal-colour",
    section: "3, 13",
    message: "Use a colour token from tokens.css, not a literal colour.",
    pattern: /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/,
    files: /\.(tsx?|css)$/,
    exempt: ART,
    samples: {
      bad: ['className="text-[#ff00aa]"', "color: rgb(10 11 12);"],
      good: ['href="#main"', 'className="text-text"'],
    },
  },
  {
    id: "default-palette",
    section: "3",
    message: "Tailwind's default palette is switched off, so this class does nothing. Use a token.",
    pattern:
      /\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
    samples: {
      bad: ['className="bg-violet-500"', 'className="text-gray-400"'],
      good: ['className="text-blue"'],
    },
  },
  {
    id: "caps-label",
    section: "4",
    message: "No all-caps or tracked-out labels.",
    pattern: /\buppercase\b|\btracking-(?:wide|wider|widest)\b|text-transform:\s*uppercase/,
    samples: { bad: ['className="uppercase tracking-wider"'], good: ['className="type-meta"'] },
  },
  {
    id: "pill",
    section: "6",
    message:
      "No pills. Status dots, avatars and indicator marks use rounded-mark; controls use rounded-control.",
    pattern: /\brounded-full\b/,
    samples: {
      bad: ['<Button className="rounded-full px-6">'],
      good: ['className="rounded-control"'],
    },
  },
  {
    id: "radius",
    section: "6",
    message: "Use a radius token: rounded-chip, rounded-control or rounded-float.",
    pattern: /\brounded(?:-[trblse]{1,2})?-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|\[)/,
    samples: {
      bad: ['className="rounded-2xl"', 'className="rounded-[12px]"'],
      good: ['className="rounded-chip"'],
    },
  },
  {
    id: "type-scale",
    section: "4",
    message: "Use the type scale (text-11 … text-72) or a type-* role, not an arbitrary size.",
    pattern: /\btext-\[\d|\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/,
    samples: {
      bad: ['className="text-[17px]"', 'className="text-sm"'],
      good: ['className="text-14"'],
    },
  },
  {
    id: "shadow",
    section: "6",
    message:
      "Shadows are only for floating layers (shadow-float). Use a hairline or a surface step.",
    pattern: /\bshadow-(?!float\b)[\w[]/,
    samples: {
      bad: ['className="shadow-lg"', 'className="shadow-[0_0_20px_red]"'],
      good: ['className="shadow-float"'],
    },
  },
  {
    id: "hover-lift",
    section: "9",
    message: "Hover changes the surface only: no scaling, lifting or shadows.",
    pattern: /\b(?:group-)?hover:(?:scale-|-?translate-y-|shadow-|rotate-)/,
    samples: {
      bad: ['className="hover:scale-105"', 'className="hover:-translate-y-1"'],
      good: ['className="hover:bg-panel-2"'],
    },
  },
  {
    id: "transition-all",
    section: "10",
    message: "Transition named properties, not `all`.",
    pattern: /\btransition-all\b|transition:\s*all\b/,
    samples: { bad: ['className="transition-all"'], good: ['className="transition-colors"'] },
  },
  {
    id: "slow-motion",
    section: "10",
    message: "Ordinary motion is 120–240 ms; only the signature reveal (640 ms) is longer.",
    pattern: /\bduration-(\d+)\b/,
    accept: (m) => Number(m[1]) > 300 && Number(m[1]) !== 640,
    samples: {
      bad: ['className="duration-700"'],
      good: ['className="duration-180"', 'className="duration-640"'],
    },
  },
  {
    id: "decorative-loop",
    section: "10",
    message: "No looping decorative animation.",
    pattern: /\banimate-(?:bounce|ping)\b/,
    samples: { bad: ['className="animate-ping"'], good: ['className="animate-spin"'] },
  },
  {
    id: "emoji",
    section: "7",
    message: "No emoji in the interface. Use a Lucide icon with a label.",
    pattern: /\p{Extended_Pictographic}/u,
    files: TSX,
    accept: (m) => !"©®™".includes(m[0]),
    samples: { bad: ["<span>🚀 Launch</span>"], good: ["<span>Launch</span>"] },
  },
  {
    id: "arrow-cta",
    section: "14",
    message: "Don't append arrows to button or link text.",
    pattern: /\s(?:→|➜|➔|->)\s*(?:<\/|["'`])/,
    files: TSX,
    samples: { bad: ["<Button>Get started →</Button>"], good: ["<Button>Get started</Button>"] },
  },
  {
    id: "meta-dots",
    section: "4",
    message: "Write meta as a sentence; dot-joined strings are template chrome.",
    pattern: /\s·\s/,
    files: TSX,
    samples: { bad: ["<p>v0.1 · Full mode</p>"], good: ["<p>Version 0.1, full mode</p>"] },
  },
  {
    id: "spaced-em-dash",
    section: "1",
    message: "Avoid spaced em dashes in interface copy.",
    pattern: /\s—\s/,
    files: TSX,
    samples: { bad: ["<p>Fast — and simple</p>"], good: ["<p>Fast and simple</p>"] },
  },
  {
    id: "filler-copy",
    section: "1",
    message: "Say what it does in plain words; this is marketing filler.",
    pattern:
      /\b(?:unlock|supercharge|seamless(?:ly)?|elevate|revolutioni[sz]e|game[- ]chang|cutting[- ]edge|next[- ]level|effortless(?:ly)?|unleash|empower|magical?|lightning[- ]fast|world[- ]class|best[- ]in[- ]class|harness the power|delve|in today's|say goodbye|ai[- ]powered|blazing(?:ly)?[- ]fast|reimagine)\b/i,
    files: TSX,
    // Only interface copy: skip imports and comments.
    accept: (_m, line) => !/^\s*(?:import|\/\/|\*|\/\*)/.test(line),
    samples: {
      bad: ["<h1>Supercharge your workflow</h1>", "<p>Seamlessly create videos</p>"],
      good: ["<h1>Draft a video from a topic</h1>"],
    },
  },
  {
    id: "mono-label",
    section: "4",
    message: "Monospace is for code and identifiers only: put it on a <code> element.",
    pattern: /\bfont-mono\b/,
    exempt: ART,
    accept: (_m, line) => !/<(?:code|kbd|pre|samp)\b/.test(line),
    samples: {
      bad: ['<span className="font-mono text-12">LIVE</span>'],
      good: ['<span className="tabular-nums">12:04</span>'],
    },
  },
];

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCAN = ["apps/web/src"];
const SKIP =
  /(node_modules|\/dist\/|routeTree\.gen\.ts$|wordmark-path\.ts$|\.test\.tsx?$|\/test\/)/;
const EXT = /\.(tsx?|css)$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.test(path)) continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (EXT.test(name)) out.push(path);
  }
  return out;
}

interface Finding {
  file: string;
  line: number;
  col: number;
  rule: Rule;
  text: string;
}

function matches(rule: Rule, line: string): RegExpExecArray[] {
  const flags = rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`;
  const re = new RegExp(rule.pattern.source, flags);
  const out: RegExpExecArray[] = [];
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (!rule.accept || rule.accept(m, line)) out.push(m);
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

function lintFile(path: string): Finding[] {
  const rel = relative(ROOT, path);
  const lines = readFileSync(path, "utf8").split("\n");
  const fileAllows = new Set(
    lines
      .slice(0, 15)
      .flatMap((l) => [...l.matchAll(/design-lint-allow-file ([\w-]+)/g)].map((m) => m[1])),
  );
  const findings: Finding[] = [];
  for (const rule of RULES) {
    if (fileAllows.has(rule.id)) continue;
    if (rule.files && !rule.files.test(rel)) continue;
    if (rule.exempt?.test(rel)) continue;
    lines.forEach((line, i) => {
      const allowHere = `${lines[i - 1] ?? ""}\n${line}`;
      if (new RegExp(`design-lint-allow ${rule.id}\\b`).test(allowHere)) return;
      for (const m of matches(rule, line)) {
        findings.push({ file: rel, line: i + 1, col: m.index + 1, rule, text: m[0] });
      }
    });
  }
  return findings;
}

function selfTest(): string[] {
  const failures: string[] = [];
  for (const rule of RULES) {
    for (const bad of rule.samples.bad)
      if (matches(rule, bad).length === 0) failures.push(`${rule.id} missed: ${bad}`);
    for (const good of rule.samples.good)
      if (matches(rule, good).length > 0) failures.push(`${rule.id} flagged good: ${good}`);
  }
  return failures;
}

const failures = selfTest();
if (failures.length > 0) {
  console.error(`design-lint self-test failed:\n  ${failures.join("\n  ")}`);
  process.exit(2);
}
if (process.argv.includes("--self-test")) console.log(`Self-test passed: ${RULES.length} rules.`);

const findings = SCAN.flatMap((d) => walk(join(ROOT, d))).flatMap(lintFile);
for (const f of findings) {
  console.error(
    `${f.file}:${f.line}:${f.col}  ${f.rule.id}  ${f.rule.message} (DESIGN.md §${f.rule.section}) [${f.text}]`,
  );
}
if (findings.length > 0) {
  console.error(
    `\n${findings.length} design problem(s). Fix them, or allow a justified exception with "design-lint-allow <rule>: <reason>".`,
  );
  process.exit(1);
}
console.log(`Design lint passed: ${RULES.length} rules, no problems.`);
