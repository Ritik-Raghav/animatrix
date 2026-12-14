// Renders the logo masters in brand/svg to PNGs, the favicon set, the web manifest and the
// social sharing image, using Chrome through Playwright. Run after `brand/build.py`:
//
//     node brand/render.mjs
//
import { chromium } from "@playwright/test";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SVG = join(ROOT, "brand/svg");
const PNG = join(ROOT, "brand/png");
const PUBLIC = join(ROOT, "apps/web/public");
const QA = join(ROOT, "docs/design/qa");
const FONT = join(
  ROOT,
  "apps/web/node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wdth-normal.woff2",
);
mkdirSync(PNG, { recursive: true });
// Embedded as a data URI: a page created with setContent can't load fonts from disk.
const FONT_B64 = readFileSync(FONT).toString("base64");

const svgText = (name) => readFileSync(join(SVG, name), "utf8");

const browser = await chromium.launch({
  channel: process.env.QA_BROWSER === "chromium" ? undefined : "chrome",
});

/** Renders `html` into a `width`×`height` PNG, transparent unless the HTML paints a background. */
async function shot(html, width, height, path) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(
    `<!doctype html><html><head><style>
      @font-face { font-family: "Instrument Sans"; src: url("data:font/woff2;base64,${FONT_B64}") format("woff2"); font-weight: 400 700; font-stretch: 75% 100%; }
      html, body { margin: 0; width: ${width}px; height: ${height}px; background: transparent; }
      svg { display: block; width: 100%; height: 100%; }
    </style></head><body>${html}</body></html>`,
    { waitUntil: "load" },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: true });
  await page.close();
  return readFileSync(path);
}

const square = (name, size, out) => shot(svgText(name), size, size, out);

// ── Brand PNGs ──────────────────────────────────────────────────────────────
for (const theme of ["graphite", "paper", "black", "white"]) {
  await square(`animatrix-mark-${theme}.svg`, 512, join(PNG, `animatrix-mark-${theme}-512.png`));
}
for (const theme of ["graphite", "paper"]) {
  const lockup = svgText(`animatrix-lockup-${theme}.svg`);
  const [, , w, h] = lockup
    .match(/viewBox="([^"]+)"/)[1]
    .split(" ")
    .map(Number);
  await shot(
    lockup,
    1200,
    Math.round((1200 * h) / w),
    join(PNG, `animatrix-lockup-${theme}-1200.png`),
  );
}
await square("animatrix-app-icon.svg", 1024, join(PNG, "animatrix-app-icon-1024.png"));

// ── Web icons ───────────────────────────────────────────────────────────────
const fav = {};
for (const size of [16, 32, 48]) {
  fav[size] = await square("animatrix-favicon.svg", size, join(PNG, `favicon-${size}.png`));
}
await square("animatrix-app-icon-square.svg", 180, join(PUBLIC, "apple-touch-icon.png"));
await square("animatrix-app-icon.svg", 192, join(PUBLIC, "icon-192.png"));
await square("animatrix-app-icon.svg", 512, join(PUBLIC, "icon-512.png"));
await square("animatrix-app-icon-maskable.svg", 512, join(PUBLIC, "icon-maskable-512.png"));
copyFileSync(join(SVG, "animatrix-favicon.svg"), join(PUBLIC, "favicon.svg"));

// A .ico holding the 16, 32 and 48 px PNGs (PNG-in-ICO, supported by every current browser).
{
  const images = [16, 32, 48].map((s) => ({ size: s, data: fav[s] }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size === 256 ? 0 : size, 0);
    e.writeUInt8(size === 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  writeFileSync(
    join(PUBLIC, "favicon.ico"),
    Buffer.concat([header, ...entries, ...images.map((i) => i.data)]),
  );
}

writeFileSync(
  join(PUBLIC, "site.webmanifest"),
  JSON.stringify(
    {
      name: "Animatrix",
      short_name: "Animatrix",
      description: "Turn a science topic into a finished animated explainer.",
      start_url: "/",
      display: "standalone",
      background_color: "#1D1E20",
      theme_color: "#1D1E20",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  ) + "\n",
);

// ── Social sharing image (1200×630) ─────────────────────────────────────────
await shot(
  `<div style="width:1200px;height:630px;background:#1d1e20;display:flex;flex-direction:column;justify-content:center;padding:0 112px;box-sizing:border-box;font-family:'Instrument Sans';gap:40px">
     <div style="width:560px">${svgText("animatrix-lockup-graphite.svg").replace("<svg ", '<svg style="width:100%;height:auto" ')}</div>
     <p style="margin:0;color:#9a9ca1;font-size:40px;line-height:1.2;font-weight:500;font-stretch:90%;letter-spacing:-0.01em;max-width:840px">Turn a science topic into a finished animated explainer, approved step by step.</p>
   </div>`,
  1200,
  630,
  join(PUBLIC, "og.png"),
);

// ── Contact sheet for review ────────────────────────────────────────────────
const sizes = [16, 24, 32, 48, 96];
const row = (bg, theme) =>
  `<div style="background:${bg};padding:28px;display:flex;align-items:flex-end;gap:28px;flex-wrap:wrap">
    ${sizes.map((s) => `<div style="width:${s}px;height:${s}px">${svgText(`animatrix-mark-${theme}.svg`)}</div>`).join("")}
    <div style="width:300px">${svgText(`animatrix-lockup-${theme}.svg`).replace("<svg ", '<svg style="width:100%;height:auto" ')}</div>
    <div style="height:22px;width:${Math.round(22 * 4.98)}px">${svgText(`animatrix-wordmark-${theme}.svg`)}</div>
    <div style="width:150px">${svgText(`animatrix-lockup-stacked-${theme}.svg`).replace("<svg ", '<svg style="width:100%;height:auto" ')}</div>
  </div>`;
await shot(
  `<div style="width:1200px;font-family:'Instrument Sans'">
    ${row("#1d1e20", "graphite")}${row("#f2f3f4", "paper")}
    <div style="background:#fff;padding:28px;display:flex;gap:28px;align-items:flex-end">
      ${[16, 32, 48, 96, 180].map((s) => `<div style="width:${s}px;height:${s}px">${svgText(s <= 48 ? "animatrix-favicon.svg" : "animatrix-app-icon.svg")}</div>`).join("")}
      <div style="width:96px;height:96px">${svgText("animatrix-mark-black.svg")}</div>
      <div style="width:96px;height:96px;background:#1b1c1e">${svgText("animatrix-mark-white.svg")}</div>
    </div>
  </div>`,
  1200,
  560,
  join(QA, "logo-contact-sheet.png"),
);

await browser.close();
console.log("Rendered PNGs, favicon set, manifest, social image and contact sheet.");
