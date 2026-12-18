// Layout audit: when the composition is rendered with --props='{"audit":true}', every Nth frame measures
// the real on-screen boxes of all visible text and marked diagram parts, and logs any collisions:
//   text ↔ text overlaps, text ↔ diagram overlaps (elements with data-obstacle), text outside the safe area.
// tools/audit.py runs the render and turns the log into a report.
import React, {useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender, getInputProps, useCurrentFrame} from 'remotion';

const SAFE = 0.025; // 2.5 % margin on every edge (1080p: 48 × 27 px)

type Box = {x0: number; y0: number; x1: number; y1: number};

const effectiveOpacity = (el: Element | null) => {
  let o = 1;
  for (let e = el; e && e instanceof Element; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    o *= parseFloat(cs.opacity || '1');
    if (o < 0.01) return 0;
  }
  return o;
};

const inter = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const area = (a: Box) => Math.max(0, a.x1 - a.x0) * Math.max(0, a.y1 - a.y0);

const circleHitsBox = (cx: number, cy: number, r: number, b: Box, ring = false) => {
  const nx = Math.max(b.x0, Math.min(cx, b.x1)), ny = Math.max(b.y0, Math.min(cy, b.y1));
  const nearInside = (nx - cx) ** 2 + (ny - cy) ** 2 < r * r;
  if (!ring) return nearInside;
  // ring (outline only): hit if the box straddles the circumference
  const corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r);
  return nearInside && corners.some((c) => !c);
};

export const Audit: React.FC<{every?: number}> = ({every = 6}) => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLDivElement>(null);
  const on = Boolean((getInputProps() as {audit?: boolean}).audit);
  useLayoutEffect(() => {
    if (!on || frame % every !== 0 || !ref.current) return;
    const root = ref.current.parentElement as HTMLElement;
    // On a composition's first mount the container can still be 0 px wide (Remotion lays it out a moment later),
    // which made every box NaN and silently hid all issues in single-frame audits (found 2026-12-01). Wait for layout.
    const handle = delayRender('layout audit');
    let tries = 0;
    const measure = () => {
      if (root.getBoundingClientRect().width === 0 && tries++ < 120) {
        requestAnimationFrame(measure);
        return;
      }
      try {
        audit(root, frame);
      } finally {
        continueRender(handle);
      }
    };
    measure();
  }, [frame, on, every]);
  return on ? <div ref={ref} style={{display: 'none'}} /> : null;
};

const audit = (root: HTMLElement, frame: number) => {
    const R = root.getBoundingClientRect();
    if (R.width === 0) {
      console.log('AUDIT ' + JSON.stringify({f: frame, issues: ['AUDIT FAILED: container never laid out']}));
      return;
    }
    // Report in the design space: 1920×1080, or 1080×1920 for a vertical Short (Animatrix).
    const DW = R.height > R.width ? 1080 : 1920, DH = R.height > R.width ? 1920 : 1080;
    const k = DW / R.width;
    const toBox = (r: DOMRect): Box => ({x0: (r.left - R.left) * k, y0: (r.top - R.top) * k, x1: (r.right - R.left) * k, y1: (r.bottom - R.top) * k});
    // SVG text boxes include the full em (empty space above caps / below baseline): trim to the glyph band
    const glyph = (b: Box): Box => {
      const h = b.y1 - b.y0;
      return {x0: b.x0, x1: b.x1, y0: b.y0 + h * 0.2, y1: b.y1 - h * 0.16};
    };
    const texts = Array.from(root.querySelectorAll('text'))
      .filter((t) => !t.closest('[data-audit="ignore"]') && (t.textContent ?? '').trim().length > 0)
      .map((t) => ({el: t, txt: (t.textContent ?? '').trim().slice(0, 40), box: glyph(toBox(t.getBoundingClientRect())), op: effectiveOpacity(t)}))
      .filter((t) => t.op > 0.2 && area(t.box) > 4);
    const obstacles = Array.from(root.querySelectorAll('[data-obstacle]'))
      .map((o) => ({name: o.getAttribute('data-obstacle') ?? '?', el: o, box: toBox(o.getBoundingClientRect()), op: effectiveOpacity(o)}))
      .filter((o) => o.op > 0.2);
    const issues: string[] = [];
    for (let i = 0; i < texts.length; i++) {
      const a = texts[i];
      if (a.box.x0 < DW * SAFE || a.box.y0 < DH * SAFE || a.box.x1 > DW * (1 - SAFE) || a.box.y1 > DH * (1 - SAFE)) {
        issues.push(`OFFSCREEN "${a.txt}"`);
      }
      for (let j = i + 1; j < texts.length; j++) {
        const b = texts[j];
        const ov = inter(a.box, b.box);
        if (ov > 0.04 * Math.min(area(a.box), area(b.box)) && ov > 30) issues.push(`TEXT×TEXT "${a.txt}" ↔ "${b.txt}"`);
      }
      for (const o of obstacles) {
        if (o.el.contains(a.el)) continue;
        if (a.el.closest('[data-plate]')) continue; // labels on a solid plate may sit on a diagram
        const kind = o.el.getAttribute('data-obstacle-kind');
        let hit = false;
        if (kind === 'circle' || kind === 'ring') {
          const cx = (o.box.x0 + o.box.x1) / 2, cy = (o.box.y0 + o.box.y1) / 2, r = (o.box.x1 - o.box.x0) / 2;
          hit = circleHitsBox(cx, cy, r, a.box, kind === 'ring');
        } else {
          const ov = inter(a.box, o.box);
          hit = ov > 0.08 * area(a.box);
        }
        if (hit) issues.push(`TEXT×${o.name.toUpperCase()} "${a.txt}"`);
      }
    }
    // text must stay inside its plate (found 2026-12-01: a readout that grows digits ran past its plate's edge)
    for (const plate of Array.from(root.querySelectorAll('[data-plate]'))) {
      if (plate.closest('[data-audit="ignore"]') || effectiveOpacity(plate) <= 0.2) continue;
      const frames = Array.from(plate.querySelectorAll('rect')).filter((r) => r.getAttribute('stroke')).map((r) => toBox(r.getBoundingClientRect()));
      if (!frames.length) continue;
      for (const t of texts) {
        if (!plate.contains(t.el)) continue;
        const b = t.box;
        // a group may hold several plates: judge each text against the outlined rect it overlaps most
        const fr = frames.reduce((a, c) => (inter(c, b) > inter(a, b) ? c : a));
        if (b.x0 < fr.x0 - 2 || b.x1 > fr.x1 + 2 || b.y0 < fr.y0 - 2 || b.y1 > fr.y1 + 2) issues.push(`PLATE OVERFLOW "${t.txt}"`);
      }
    }
    if (texts.length && (getInputProps() as {collectText?: boolean}).collectText) {
      console.log('QC_TEXT ' + JSON.stringify({f: frame, labels: texts.map((t) => (t.el.textContent ?? '').trim().slice(0, 200))}));
    }
    if (issues.length) console.log('AUDIT ' + JSON.stringify({f: frame, issues: Array.from(new Set(issues))}));
};
