/**
 * Visual QA: screenshots of each route at the five DESIGN.md viewports, in both themes, plus
 * automatic checks for horizontal overflow, console errors, text that overflows its box, and the
 * rendered design audit (generic "AI slop" patterns and drift from DESIGN.md).
 *
 *   bun run qa:visual -- / /jobs          (app must be running; QA_BASE_URL defaults to :5173)
 *   QA_STUBS=e2e/qa-stubs/voice.ts bun run qa:visual -- "/providers?tab=voice"
 *                                         (a module whose default export stubs API routes, so a
 *                                          populated state can be checked without real data)
 *   QA_CLICK=Notifications bun run qa:visual -- /
 *                                         (clicks the button with that accessible name first,
 *                                          to check a popover or menu; screens get a suffix)
 *
 * Screenshots go to docs/design/qa/<screen>/<viewport>-<theme>.png. Look at them: passing the
 * checks doesn't mean the screen is good.
 */
import { chromium, type Page } from "@playwright/test";
import { auditDesign, formatFindings } from "./design-audit.ts";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = process.env.QA_BASE_URL ?? "http://localhost:5173";
const OUT = process.env.QA_OUT ?? "docs/design/qa";
const VIEWPORTS = [
  { name: "1920", width: 1920, height: 1080 },
  { name: "1440", width: 1440, height: 900 },
  { name: "1280", width: 1280, height: 800 },
  { name: "768", width: 768, height: 1024 },
  { name: "390", width: 390, height: 844 },
] as const;
const THEMES = [
  { name: "graphite", scheme: "dark" },
  { name: "paper", scheme: "light" },
] as const;

type Stub = (page: Page) => Promise<void>;
const stub: Stub | null = process.env.QA_STUBS
  ? ((await import(pathToFileURL(resolve(process.env.QA_STUBS)).href)) as { default: Stub }).default
  : null;

const routes = process.argv.slice(2).filter((a) => a.startsWith("/"));
if (routes.length === 0) routes.push("/");

const click = process.env.QA_CLICK;
const screenName = (route: string) =>
  (route === "/" ? "home" : route.replace(/^\//, "").replace(/\//g, "-")) +
  (click ? `-${click.toLowerCase().replace(/\W+/g, "-")}` : "");

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    );
  });
}

/** Text elements whose content is wider than their box and not deliberately truncated. */
async function clippedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>("main *, aside *, header *"),
    )) {
      if (el.children.length > 0 || !el.textContent?.trim()) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      // Visually hidden (screen-reader-only) text is meant to be clipped.
      if (el.clientWidth <= 1 || style.clip === "rect(0px, 0px, 0px, 0px)") continue;
      const truncates = style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none";
      if (!truncates && el.scrollWidth > el.clientWidth + 1 && style.overflowX !== "visible") {
        out.push(el.textContent.trim().slice(0, 40));
      }
    }
    return out;
  });
}

const browser = await chromium.launch({
  channel: process.env.QA_BROWSER === "chromium" ? undefined : "chrome",
});
let problems = 0;

for (const route of routes) {
  const dir = join(OUT, screenName(route));
  mkdirSync(dir, { recursive: true });
  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: theme.scheme,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));

      await stub?.(page);
      await page.goto(BASE + route, { waitUntil: "networkidle" });
      if (click) await page.getByRole("button", { name: click }).first().click();
      await settle(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      const clipped = await clippedText(page);
      const design = await auditDesign(page);
      const designErrors = design.filter((f) => f.severity === "error");
      const designWarnings = design.filter((f) => f.severity === "warning");
      const file = join(dir, `${vp.name}-${theme.name}.png`);
      await page.screenshot({ path: file, fullPage: true });

      const issues = [
        overflow > 0 ? `horizontal overflow ${overflow}px` : "",
        errors.length ? `console errors: ${errors.join(" | ").slice(0, 200)}` : "",
        clipped.length ? `clipped text: ${clipped.join(", ")}` : "",
        designErrors.length ? `design audit:\n${formatFindings(designErrors)}` : "",
      ].filter(Boolean);
      problems += issues.length;
      console.log(
        `${issues.length ? "✗" : "✓"} ${route} ${vp.name}×${vp.height} ${theme.name}${issues.length ? `  ${issues.join("; ")}` : ""}`,
      );
      if (designWarnings.length) console.log(formatFindings(designWarnings));
      await context.close();
    }
  }
}

await browser.close();
console.log(
  problems
    ? `\n${problems} problem(s) found.`
    : "\nNo automatic problems found. Now look at the screenshots.",
);
process.exit(problems ? 1 : 0);
