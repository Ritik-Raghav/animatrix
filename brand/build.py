"""
Builds the Animatrix logo masters (SVG) from first principles, so the logo can be regenerated exactly.

    python3 -m venv .fontenv && .fontenv/bin/pip install fonttools brotli uharfbuzz
    .fontenv/bin/python brand/build.py        # writes brand/svg/*.svg and the in-app wordmark path
    node brand/render.mjs                     # renders PNGs, the favicon set and the social image

The mark ("Ease") is drawn on a 32-unit grid: an ease-in-out curve from a blue start point (the rough)
to a red key. The wordmark is Instrument Sans (OFL) at weight 600 and width 88, set lowercase with
kerning, converted to outlines, with a red key in place of the dot of the last "i".
"""

from __future__ import annotations

import io
import json
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "apps/web/node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wdth-normal.woff2"
OUT = ROOT / "brand/svg"
APP_WORDMARK_TS = ROOT / "apps/web/src/components/brand/wordmark-path.ts"

TEXT = "animatrıx"  # dotless i in "rix": its dot becomes the key
WEIGHT = 600
WIDTH = 88
TRACKING = -0.015  # em

PALETTES = {
    "graphite": {"fg": "#ECEDEE", "blue": "#8FD2E8", "red": "#F66A6E"},  # for dark backgrounds
    "paper": {"fg": "#1B1C1E", "blue": "#16698A", "red": "#B42C35"},  # for light backgrounds
    "black": {"fg": "#1B1C1E", "blue": "#1B1C1E", "red": "#1B1C1E"},  # one colour, dark
    "white": {"fg": "#FFFFFF", "blue": "#FFFFFF", "red": "#FFFFFF"},  # one colour, reversed
}
GRAPHITE = "#1D1E20"


# ── The mark ────────────────────────────────────────────────────────────────

def diamond(cx: float, cy: float, side: float, fill: str) -> str:
    return (
        f'<rect x="{cx - side / 2:.3f}" y="{cy - side / 2:.3f}" width="{side}" height="{side}" '
        f'transform="rotate(45 {cx} {cy})" fill="{fill}"/>'
    )


def mark_body(p: dict, detail: bool = False) -> str:
    """Optically centred in the 32-unit box. One design at every size; `detail` (the Bezier handles)
    exists only for illustrations, never for the logo itself."""
    parts = []
    if detail:
        parts.append(f'<path d="M3.9 23.6H11.9M26.9 9.6H18.9" stroke="{p["blue"]}" stroke-width="1"/>')
        parts.append(f'<circle cx="11.9" cy="23.6" r="1.25" fill="{p["blue"]}"/>')
        parts.append(f'<circle cx="18.9" cy="9.6" r="1.25" fill="{p["blue"]}"/>')
    parts.append(
        f'<path d="M3.9 23.6C13.9 23.6 16.9 9.6 26.9 9.6" fill="none" stroke="{p["fg"]}" '
        'stroke-width="3" stroke-linecap="round"/>'
    )
    parts.append(f'<circle cx="3.9" cy="23.6" r="2.4" fill="{p["blue"]}"/>')
    parts.append(diamond(26.9, 9.6, 5.2, p["red"]))
    return "".join(parts)


# ── The wordmark ────────────────────────────────────────────────────────────

def build_wordmark() -> dict:
    var_font = TTFont(FONT)
    # HarfBuzz can't read WOFF2, so hand it the decompressed TrueType bytes.
    raw = io.BytesIO()
    plain = TTFont(FONT)
    plain.flavor = None
    plain.save(raw)
    blob = raw.getvalue()
    upem = var_font["head"].unitsPerEm
    static = instancer.instantiateVariableFont(var_font, {"wght": WEIGHT, "wdth": WIDTH})
    glyph_set = static.getGlyphSet()
    names = static.getGlyphOrder()

    # Shape with HarfBuzz at the same variation, so kerning and advances are exact.
    hb_face = hb.Face(blob)
    hb_font = hb.Font(hb_face)
    hb_font.set_variations({"wght": WEIGHT, "wdth": WIDTH})
    buf = hb.Buffer()
    buf.add_str(TEXT)
    buf.guess_segment_properties()
    hb.shape(hb_font, buf, {"kern": True, "liga": True})

    tracking = TRACKING * upem
    x = 0.0
    paths: list[str] = []
    placed: list[tuple[str, float]] = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = names[info.codepoint]
        # 0.1 font units (1/10000 em) is far below anything visible; it keeps the paths small.
        pen = SVGPathPen(glyph_set, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        # Font units are y-up; flip to SVG's y-down around the baseline.
        glyph_set[name].draw(TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)))
        paths.append(pen.getCommands())
        placed.append((name, x + pos.x_offset))
        x += pos.x_advance + tracking
    advance = x - tracking

    # Ink bounds of the whole word (y-up), to crop tightly.
    bounds = [float("inf"), float("inf"), float("-inf"), float("-inf")]
    for name, gx in placed:
        bp = BoundsPen(glyph_set)
        glyph_set[name].draw(bp)
        if bp.bounds:
            x0, y0, x1, y1 = bp.bounds
            bounds = [min(bounds[0], x0 + gx), min(bounds[1], y0), max(bounds[2], x1 + gx), max(bounds[3], y1)]

    # Where a regular "i" puts its dot: the highest contour of the "i" glyph (decomposed, since
    # fonts usually build "i" from a stem and a dot component).
    rec = DecomposingRecordingPen(glyph_set)
    glyph_set["i"].draw(rec)
    contours, current = [], []
    for op, args in rec.value:
        current.append((op, args))
        if op in ("closePath", "endPath"):
            contours.append(current)
            current = []
    dot = None
    for contour in contours:
        bp = BoundsPen(glyph_set)
        rp = RecordingPen()
        rp.value = contour
        rp.replay(bp)
        if bp.bounds and (dot is None or bp.bounds[1] > dot[1]):
            dot = bp.bounds
    assert dot, "no dot found on i"
    i_bp = BoundsPen(glyph_set)
    glyph_set["i"].draw(i_bp)
    dotless_glyph = static.getBestCmap()[0x0131]
    dotless_name, dotless_x = next((n, gx) for n, gx in placed if n == dotless_glyph)
    dl = BoundsPen(glyph_set)
    glyph_set[dotless_name].draw(dl)
    stem_centre = dotless_x + (dl.bounds[0] + dl.bounds[2]) / 2
    dot_w, dot_h = dot[2] - dot[0], dot[3] - dot[1]
    key_side = max(dot_w, dot_h) * 0.9  # rotated 45°, its diagonal is ~1.27× the dot
    key_cy = (dot[1] + dot[3]) / 2
    key_top = key_cy + key_side * 0.7071
    top = max(bounds[3], key_top)

    return {
        "upem": upem,
        "d": " ".join(paths),
        "advance": advance,
        "ink": {"x0": bounds[0], "x1": bounds[2], "baseline_to_top": top, "bottom": bounds[1]},
        "x_height": static["OS/2"].sxHeight,
        "key": {"cx": stem_centre, "cy": -key_cy, "side": key_side},
    }


def wordmark_svg(w: dict, p: dict) -> str:
    x0, x1 = w["ink"]["x0"], w["ink"]["x1"]
    top, bottom = w["ink"]["baseline_to_top"], w["ink"]["bottom"]
    vb = f"{x0:.1f} {-top:.1f} {x1 - x0:.1f} {top - bottom:.1f}"
    k = w["key"]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Animatrix">'
        f'<path d="{w["d"]}" fill="{p["fg"]}"/>{diamond(k["cx"], k["cy"], round(k["side"], 2), p["red"])}</svg>\n'
    )


# ── Lockups ─────────────────────────────────────────────────────────────────

def lockup_horizontal(w: dict, p: dict) -> str:
    """Mark height is 2.3× the x-height; the mark centres on the x-height's middle."""
    xh = w["x_height"]
    mark = xh * 2.3  # rendered size of the 32-unit box, in font units
    s = mark / 32
    gap = mark * 0.28
    x0, x1 = w["ink"]["x0"], w["ink"]["x1"]
    top, bottom = w["ink"]["baseline_to_top"], w["ink"]["bottom"]
    mark_top = -(xh / 2) - mark / 2
    view_top = min(mark_top, -top)
    view_bottom = max(mark_top + mark, -bottom)
    word_shift = mark + gap - x0
    k = w["key"]
    width = mark + gap + (x1 - x0)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {view_top:.1f} {width:.1f} {view_bottom - view_top:.1f}" '
        'role="img" aria-label="Animatrix">'
        f'<g transform="translate(0 {mark_top:.2f}) scale({s:.4f})">{mark_body(p)}</g>'
        f'<g transform="translate({word_shift:.2f} 0)"><path d="{w["d"]}" fill="{p["fg"]}"/>'
        f'{diamond(k["cx"], k["cy"], round(k["side"], 2), p["red"])}</g></svg>\n'
    )


def lockup_stacked(w: dict, p: dict) -> str:
    xh = w["x_height"]
    mark = xh * 3.6
    s = mark / 32
    x0, x1 = w["ink"]["x0"], w["ink"]["x1"]
    top, bottom = w["ink"]["baseline_to_top"], w["ink"]["bottom"]
    word_w = x1 - x0
    width = max(word_w, mark)
    gap = mark * 0.18
    word_top = mark + gap
    word_baseline = word_top + top
    k = w["key"]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.1f} {word_baseline - bottom:.1f}" '
        'role="img" aria-label="Animatrix">'
        f'<g transform="translate({(width - mark) / 2:.2f} 0) scale({s:.4f})">{mark_body(p)}</g>'
        f'<g transform="translate({(width - word_w) / 2 - x0:.2f} {word_baseline:.2f})"><path d="{w["d"]}" fill="{p["fg"]}"/>'
        f'{diamond(k["cx"], k["cy"], round(k["side"], 2), p["red"])}</g></svg>\n'
    )


def mark_svg(p: dict) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Animatrix">'
        f"{mark_body(p)}</svg>\n"
    )


def app_icon_svg(rounded: bool, safe: float) -> str:
    """The mark on graphite. `safe` is the share of the square the 32-unit box fills."""
    size = 32 * safe
    offset = (32 - size) / 2
    rx = ' rx="7.2"' if rounded else ""
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Animatrix">'
        f'<rect width="32" height="32"{rx} fill="{GRAPHITE}"/>'
        f'<g transform="translate({offset:.3f} {offset:.3f}) scale({safe})">{mark_body(PALETTES["graphite"])}</g></svg>\n'
    )


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    w = build_wordmark()
    files = {}
    for name, p in PALETTES.items():
        files[f"animatrix-mark-{name}.svg"] = mark_svg(p)
        files[f"animatrix-wordmark-{name}.svg"] = wordmark_svg(w, p)
        files[f"animatrix-lockup-{name}.svg"] = lockup_horizontal(w, p)
        files[f"animatrix-lockup-stacked-{name}.svg"] = lockup_stacked(w, p)
    files["animatrix-app-icon.svg"] = app_icon_svg(rounded=True, safe=0.72)
    files["animatrix-favicon.svg"] = app_icon_svg(rounded=True, safe=0.84)  # fuller, for 16–48 px
    files["animatrix-app-icon-square.svg"] = app_icon_svg(rounded=False, safe=0.72)
    files["animatrix-app-icon-maskable.svg"] = app_icon_svg(rounded=False, safe=0.58)
    for fname, content in files.items():
        (OUT / fname).write_text(content)

    # The in-app wordmark uses the same outlines (no dependence on font loading).
    k = w["key"]
    x0, x1 = w["ink"]["x0"], w["ink"]["x1"]
    top, bottom = w["ink"]["baseline_to_top"], w["ink"]["bottom"]
    APP_WORDMARK_TS.write_text(
        "// Generated by brand/build.py. Don't edit by hand: change the script and run it again.\n"
        f'export const WORDMARK_VIEWBOX = "{x0:.1f} {-top:.1f} {x1 - x0:.1f} {top - bottom:.1f}";\n'
        f'export const WORDMARK_PATH =\n  "{w["d"]}";\n'
        f"export const WORDMARK_KEY = {{ cx: {k['cx']:.2f}, cy: {k['cy']:.2f}, side: {k['side']:.2f} }};\n"
        f"/** Width ÷ height of the wordmark's ink box. */\n"
        f"export const WORDMARK_ASPECT = {(x1 - x0) / (top - bottom):.4f};\n"
    )
    print(json.dumps({"files": len(files), "upem": w["upem"], "x_height": w["x_height"], "key": w["key"], "ink": w["ink"]}, indent=1))


if __name__ == "__main__":
    main()
