/**
 * Rendered design audit: inspects what actually reaches the screen (computed styles of every
 * visible element) for generic "AI slop" patterns and drift from DESIGN.md. Used by
 * `bun run qa:visual` and by the Playwright suite (e2e/design.spec.ts).
 *
 * Errors fail the run; warnings are printed for a human to judge.
 */
import type { Page } from "@playwright/test";

export interface DesignFinding {
  severity: "error" | "warning";
  rule: string;
  message: string;
  /** A short description of where: tag, classes and text. */
  where: string;
}

/** Tokens whose colours may appear in the interface (DESIGN.md section 3). */
const TOKENS = [
  "--bg",
  "--panel",
  "--panel-2",
  "--well",
  "--stage",
  "--rule",
  "--rule-strong",
  "--text",
  "--text-2",
  "--text-3",
  "--blue",
  "--on-blue",
  "--red",
  "--green",
  "--amber",
  "--scrim",
  "--frame-edge",
  "--frame-badge",
  "--frame-badge-text",
];

/** Bringhurst's scale from DESIGN.md section 4, in px. Display and title roles use clamp(). */
const TYPE_SCALE = [11, 12, 13, 14, 16, 18, 21, 24, 36, 48, 60, 72];

export async function auditDesign(page: Page): Promise<DesignFinding[]> {
  return page.evaluate(
    ({ tokens, scale }) => {
      const findings: {
        severity: "error" | "warning";
        rule: string;
        message: string;
        where: string;
      }[] = [];
      const seen = new Set<string>();
      const add = (severity: "error" | "warning", rule: string, message: string, el: Element) => {
        const cls =
          typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 4).join(".") : "";
        const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
        const where = `<${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""}>${text ? ` "${text}"` : ""}`;
        const key = `${rule}|${where}`;
        if (seen.has(key)) return;
        seen.add(key);
        findings.push({ severity, rule, message, where });
      };

      // Resolve every token to an RGB triple, using the browser's own colour parser.
      const probe = document.createElement("span");
      document.body.appendChild(probe);
      /** Any computed colour (rgb, oklab, oklch, color(srgb …)) as 0–255 RGB plus alpha. */
      const parse = (value: string): [number, number, number, number] | null => {
        const nums = (value.match(/-?[\d.]+(?:e-?\d+)?%?/g) ?? []).map((n) =>
          n.endsWith("%") ? Number.parseFloat(n) / 100 : Number.parseFloat(n),
        );
        const alpha = value.includes("/")
          ? (nums[3] ?? 1)
          : value.startsWith("rgba")
            ? (nums[3] ?? 1)
            : 1;
        if (value.startsWith("rgb")) return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0, alpha];
        if (value.startsWith("color(srgb"))
          return [(nums[0] ?? 0) * 255, (nums[1] ?? 0) * 255, (nums[2] ?? 0) * 255, alpha];
        let L: number, a: number, b: number;
        if (value.startsWith("oklab")) [L, a, b] = [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
        else if (value.startsWith("oklch")) {
          const [l, c, h] = [nums[0] ?? 0, nums[1] ?? 0, ((nums[2] ?? 0) * Math.PI) / 180];
          [L, a, b] = [l, c * Math.cos(h), c * Math.sin(h)];
        } else return null;
        const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
        const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
        const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
        const lin = [
          4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
          -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
          -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
        ];
        const gamma = (c: number) => {
          const v = Math.min(1, Math.max(0, c));
          return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
        };
        return [gamma(lin[0] ?? 0), gamma(lin[1] ?? 0), gamma(lin[2] ?? 0), alpha];
      };
      const rgbOf = (css: string): [number, number, number, number] | null => {
        probe.style.color = "";
        probe.style.color = css;
        return parse(getComputedStyle(probe).color);
      };
      const palette = tokens
        .map((t) => rgbOf(`var(${t})`))
        .filter((c): c is [number, number, number, number] => !!c);
      // The probe must stay attached while colours are compared: a detached element computes no colour.
      const onPalette = (css: string) => {
        const c = rgbOf(css);
        if (!c || c[3] === 0) return true;
        // Compare hue and lightness only: alpha variants of a token (washes, 45% borders) are fine.
        return palette.some(
          (p) =>
            Math.abs(p[0] - c[0]) <= 3 && Math.abs(p[1] - c[1]) <= 3 && Math.abs(p[2] - c[2]) <= 3,
        );
      };

      const floating =
        "[role=dialog],[role=menu],[role=listbox],[role=tooltip],[data-radix-popper-content-wrapper],[data-sonner-toast]";
      const all = Array.from(document.querySelectorAll<HTMLElement>("body *")).filter((el) => {
        if (el === probe || el.closest("svg") || el.tagName === "SCRIPT" || el.tagName === "STYLE")
          return false;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return (
          r.width > 0 &&
          r.height > 0 &&
          s.visibility !== "hidden" &&
          s.display !== "none" &&
          Number(s.opacity) > 0
        );
      });

      let textBlocks = 0;
      let centred = 0;
      const families = new Set<string>();

      for (const el of all) {
        const s = getComputedStyle(el);
        const hasText = Array.from(el.childNodes).some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        );

        if (s.backgroundImage.includes("gradient"))
          add("error", "gradient", "Gradient in the interface.", el);
        if (s.backdropFilter && s.backdropFilter !== "none")
          add("error", "glass", "Backdrop blur (glass).", el);
        if (/blur\(/.test(s.filter)) add("error", "glow", "Blur filter (glow or blob).", el);
        if (s.textShadow !== "none") add("error", "glow", "Text shadow.", el);

        // Shadows: hairline rings (no blur) are borders; blurred shadows only on floating layers.
        if (s.boxShadow !== "none" && !el.closest(floating)) {
          const blurred = s.boxShadow.split(/,(?![^(]*\))/).some((part) => {
            const nums =
              part
                .replace(/rgba?\([^)]*\)|oklab\([^)]*\)|oklch\([^)]*\)/g, "")
                .match(/-?[\d.]+px/g) ?? [];
            return Number.parseFloat(nums[2] ?? "0") > 0;
          });
          if (blurred) add("error", "shadow", "Blurred shadow inside the app plane.", el);
        }

        if (hasText) {
          if (s.textTransform === "uppercase") add("error", "caps", "All-caps text.", el);
          const tracking = Number.parseFloat(s.letterSpacing) / Number.parseFloat(s.fontSize);
          if (tracking > 0.06) add("error", "tracking", "Tracked-out text.", el);
          const family = s.fontFamily.split(",")[0]?.replace(/["']/g, "").trim() ?? "";
          families.add(family);
          const isCode = !!el.closest("code,kbd,pre,samp") || /mono/i.test(s.fontFamily);
          if (!isCode && !family.startsWith("Instrument Sans"))
            add("error", "font", `Off-system font: ${family}.`, el);
          const size = Math.round(Number.parseFloat(s.fontSize));
          const roleSized = !!el.closest(".type-display,.type-title");
          if (!roleSized && !isCode && !scale.includes(size))
            add("warning", "type-scale", `Font size ${size}px is off the scale.`, el);
          if (size < 11) add("error", "tiny-text", `Text at ${size}px is too small.`, el);
          if ((el.textContent ?? "").trim().length > 24) {
            textBlocks++;
            if (s.textAlign === "center") centred++;
          }
          if (/\p{Extended_Pictographic}/u.test((el.textContent ?? "").replace(/[©®™]/g, "")))
            add("error", "emoji", "Emoji in the interface.", el);
        }

        if (!onPalette(s.color) && hasText)
          add("error", "colour", `Text colour ${s.color} isn't a token.`, el);
        if (!onPalette(s.backgroundColor))
          add("error", "colour", `Background ${s.backgroundColor} isn't a token.`, el);
        if (Number.parseFloat(s.borderTopWidth) > 0 && !onPalette(s.borderTopColor))
          add("error", "colour", `Border ${s.borderTopColor} isn't a token.`, el);

        const interactive = el.matches(
          "button,a,[role=button],input,select,[role=radio],[role=tab]",
        );
        if (interactive) {
          const r = el.getBoundingClientRect();
          const radius = Number.parseFloat(s.borderTopLeftRadius);
          if (r.height >= 20 && r.width > r.height * 1.6 && radius >= r.height / 2 - 1)
            add("error", "pill", "Pill-shaped control.", el);
          const label = (el.textContent ?? "").trim();
          if (/(?:→|->|➜)$/.test(label))
            add("error", "arrow-cta", "Arrow appended to the label.", el);
        }
      }

      probe.remove();
      if (palette.length < tokens.length - 4) {
        findings.push({
          severity: "error",
          rule: "audit",
          message: `Only ${palette.length} of ${tokens.length} colour tokens resolved.`,
          where: "page",
        });
      }

      if (textBlocks >= 6 && centred / textBlocks > 0.5) {
        findings.push({
          severity: "error",
          rule: "centred",
          message: `${centred} of ${textBlocks} text blocks are centred.`,
          where: "page",
        });
      }
      const nonCode = [...families].filter((f) => !/mono/i.test(f) && f);
      if (nonCode.length > 2) {
        findings.push({
          severity: "error",
          rule: "fonts",
          message: `Too many typefaces: ${nonCode.join(", ")}.`,
          where: "page",
        });
      }
      return findings;
    },
    { tokens: TOKENS, scale: TYPE_SCALE },
  );
}

export function formatFindings(findings: DesignFinding[]): string {
  return findings
    .map((f) => `  ${f.severity === "error" ? "✗" : "!"} ${f.rule}: ${f.message} ${f.where}`)
    .join("\n");
}
