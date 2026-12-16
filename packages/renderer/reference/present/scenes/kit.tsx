// Shared pieces for the animated scenes of "You've Never Seen the Present" (step 6). Everything is drawn in the
// 1920×1080 SVG space with a Look (look.ts); frames are absolute composition frames.
import React from 'react';
import {AbsoluteFill, random} from 'remotion';
import {ease, lerp, prog} from '../../../shared/anim';
import {GlowF, Svg, W, H} from '../art';
import type {Look} from '../look';

export {W, H};

/** Soft edge darkening (fixed, never animated: no whole-frame brightness changes). */
export const Vignette: React.FC<{look: Look}> = ({look}) => (
  <AbsoluteFill style={{background: look.flat
    ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(10,6,40,0.32) 100%)'
    : 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(2,4,10,0.55) 100%)'}} />
);

/** A full frame: background colour, the SVG stage, the vignette. */
export const Frame: React.FC<{look: Look; bg?: string; vignette?: boolean; children: React.ReactNode; over?: React.ReactNode}> = ({look, bg, vignette = true, children, over}) => (
  <AbsoluteFill style={{backgroundColor: bg ?? look.skyTop}}>
    <Svg>{children}</Svg>
    {vignette && <Vignette look={look} />}
    {over}
  </AbsoluteFill>
);

/** A gradient backdrop in the look's night colours. */
export const Backdrop: React.FC<{look: Look; id: string; cx?: number; cy?: number}> = ({look, id, cx = 0.5, cy = 0.45}) => (
  <g>
    <defs>
      <radialGradient id={`${id}-bd`} cx={cx} cy={cy} r="0.75">
        <stop offset="0" stopColor={look.skyLow} />
        <stop offset="0.55" stopColor={look.skyMid} />
        <stop offset="1" stopColor={look.skyTop} />
      </radialGradient>
    </defs>
    <rect x={-W} y={-H} width={W * 3} height={H * 3} fill={`url(#${id}-bd)`} />
  </g>
);

/** Camera: looks at (x, y) with zoom z (and an optional roll in degrees). */
export const Cam: React.FC<{x?: number; y?: number; z?: number; rot?: number; children: React.ReactNode}> = ({x = W / 2, y = H / 2, z = 1, rot = 0, children}) => (
  <g transform={`translate(${W / 2} ${H / 2}) rotate(${rot}) scale(${z}) translate(${-x} ${-y})`}>{children}</g>
);

/** A short on-screen label (at most one per beat). */
export const Label: React.FC<{look: Look; x: number; y: number; children: React.ReactNode; size?: number; color?: string; anchor?: 'start' | 'middle' | 'end'; op?: number}> = ({
  look, x, y, children, size = 26, color, anchor = 'middle', op = 1,
}) => (
  <text x={x} y={y} fill={color ?? look.ink} opacity={op} fontFamily={look.name === 'neon' ? look.counterFont : look.display} fontWeight={look.flat ? 900 : 700}
    fontSize={size} letterSpacing={size * (look.flat ? 0.06 : 0.16)} textAnchor={anchor}
    stroke={look.flat ? look.shadow : 'none'} strokeOpacity={0.35} strokeWidth={size * 0.06} paintOrder="stroke">{children}</text>
);

/** The lag counter with optional wobbling digits (each glyph jitters by `wobble` px). */
export const Counter: React.FC<{look: Look; x: number; y: number; value: string; label: string; size?: number; wobble?: number; t?: number; op?: number; unit?: string}> = ({
  look, x, y, value, label, size = 44, wobble = 0, t = 0, op = 1, unit = 's',
}) => {
  const w = Math.max(size * 0.62 * value.length + size * 1.9, label.length * size * (look.name === 'neon' ? 0.29 : 0.25) + size * 1.4);
  return (
    <g opacity={op} data-plate="1">
      <rect x={x} y={y} width={w} height={size * 1.95} rx={look.flat ? size * 0.5 : 12} fill={look.panel} opacity={look.flat ? 0.88 : 0.8}
        stroke={look.flat ? 'none' : look.seen} strokeWidth={1.8} />
      <text x={x + size * 0.55} y={y + size * 0.72} fill={look.inkDim} fontFamily={look.counterFont} fontWeight={700} fontSize={size * 0.34} letterSpacing={size * 0.08}>{label}</text>
      <g data-audit={wobble ? 'ignore' : undefined}>
      {value.split('').map((ch, i) => {
        const j = Math.floor(t * 14);
        const dx = wobble ? (random(`wx${i}-${j}`) - 0.5) * wobble : 0, dy = wobble ? (random(`wy${i}-${j}`) - 0.5) * Math.min(wobble, 8) * 0.5 : 0;
        return (
          <text key={i} x={x + size * 0.55 + i * size * 0.62 + dx} y={y + size * 1.6 + dy} fill={look.seen} fontFamily={look.counterFont} fontWeight={look.counterWeight} fontSize={size}>{ch}</text>
        );
      })}
      </g>
      <text x={x + size * 0.55 + value.length * size * 0.62 + 8} y={y + size * 1.6} fill={look.inkDim} fontFamily={look.counterFont} fontWeight={700} fontSize={size * 0.5}>{unit}</text>
    </g>
  );
};

/** Magenta scissors (the brain's edits). Pivot at (0,0), blades point to +x. open: 0 shut .. 1 wide. */
export const Scissors: React.FC<{look: Look; x: number; y: number; s?: number; rot?: number; open: number; id: string}> = ({look, x, y, s = 1, rot = 0, open, id}) => {
  const a = 4 + open * 18;
  const half = (sgn: 1 | -1) => (
    <g transform={`rotate(${sgn * a})`}>
      <path d={`M-6 ${-sgn * 4} L150 ${-sgn * 2} Q160 0 150 ${sgn * 4} L-6 ${sgn * 12} Z`} fill={look.flat ? '#FFFFFF' : '#DDE6F7'} stroke={look.flat ? look.shadow : '#9AA7C4'} strokeOpacity={0.4} strokeWidth={2} />
      <path d={`M-10 ${sgn * 6} Q-60 ${sgn * 20} -84 ${sgn * 40}`} fill="none" stroke={look.edit} strokeWidth={14} strokeLinecap="round" />
      <ellipse cx={-104} cy={sgn * 52} rx={30} ry={24} fill="none" stroke={look.edit} strokeWidth={13} />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <defs>{look.glow && <GlowF id={`${id}-g`} std={6} />}</defs>
      <g filter={look.glow ? `url(#${id}-g)` : undefined}>
        {half(1)}
        {half(-1)}
      </g>
      <circle r={9} fill={look.editSoft} />
    </g>
  );
};

/** A magenta paintbrush; tip at (0,0), handle up and to the right of `rot` 0. */
export const Brush: React.FC<{look: Look; x: number; y: number; s?: number; rot?: number}> = ({look, x, y, s = 1, rot = 0}) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <path d="M0 0 C-14 -30 -18 -70 -6 -96 L22 -88 C26 -60 18 -26 0 0 Z" fill={look.edit} />
    <path d="M-6 -96 L22 -88 L28 -112 L-2 -122 Z" fill={look.flat ? '#E9E3FF' : '#B9C4DE'} />
    <path d="M-2 -122 L28 -112 L74 -300 Q70 -318 52 -320 Z" fill={look.flat ? '#8A5FB4' : '#2A3F70'} />
    <path d="M10 -150 L44 -290" stroke="#FFFFFF" strokeWidth={4} opacity={0.3} strokeLinecap="round" />
  </g>
);

/** One five-bar tally group at (x, y), height h. */
export const Tally: React.FC<{x: number; y: number; h?: number; color: string; op?: number; n?: number}> = ({x, y, h = 80, color, op = 1, n = 5}) => (
  <g stroke={color} strokeWidth={h * 0.07} strokeLinecap="round" opacity={op}>
    {[0, 1, 2, 3].slice(0, Math.min(4, n)).map((k) => <line key={k} x1={x + k * h * 0.18} y1={y} x2={x + k * h * 0.18 + h * 0.02} y2={y + h} />)}
    {n >= 5 && <line x1={x - h * 0.1} y1={y + h * 0.78} x2={x + h * 0.66} y2={y + h * 0.2} />}
  </g>
);

const bez = (t: number, p0: number, p1: number, p2: number, p3: number) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;

/**
 * A close-up eye (local: centred on (0,0), about 900 × 420 inside a skin field). gx, gy: gaze (-1..1); blink 0..1;
 * pupil: 0.3..0.7 of the iris.
 */
export const BigEye: React.FC<{look: Look; id: string; gx?: number; gy?: number; blink?: number; pupil?: number; skin?: boolean}> = ({
  look, id, gx = 0, gy = 0, blink = 0, pupil = 0.42, skin = true,
}) => {
  const P = look.person;
  const up = -210, lo = 170; // control heights of the upper and lower lid curves
  const lid = lerp(up, lo, Math.max(0, Math.min(1, blink)));
  const almond = `M-430 0 C-270 ${up} 270 ${up} 430 0 C270 ${lo} -270 ${lo} -430 0 Z`;
  const ix = gx * 150, iy = gy * 60, ir = 122;
  const lashes = Array.from({length: 15}, (_, i) => {
    const t = 0.12 + (i / 14) * 0.78;
    const x = bez(t, -430, -270, 270, 430), y = bez(t, 0, lid, lid, 0);
    const k = (t - 0.5) * 2;
    return <path key={i} d={`M${x} ${y} q${k * 26} ${-34} ${k * 50 + 6} ${-58}`} fill="none" stroke="#1A1018" strokeWidth={7} strokeLinecap="round" />;
  });
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-sk`} cx="0.45" cy="0.4" r="0.8">
          <stop offset="0" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skinShade} />
        </radialGradient>
        <radialGradient id={`${id}-sc`} cx="0.5" cy="0.45" r="0.6">
          <stop offset="0.55" stopColor="#FFFFFF" />
          <stop offset="1" stopColor={look.flat ? '#E8D7D5' : '#B9C3DA'} />
        </radialGradient>
        <radialGradient id={`${id}-ir`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.3" stopColor={look.seenSoft} />
          <stop offset="0.7" stopColor={look.iris} />
          <stop offset="1" stopColor={look.irisDark} />
        </radialGradient>
        <clipPath id={`${id}-al`}><path d={almond} /></clipPath>
      </defs>
      {skin && <ellipse cx={0} cy={0} rx={620} ry={360} fill={`url(#${id}-sk)`} />}
      {skin && <path d={`M-470 -40 C-300 -300 300 -300 470 -40`} fill="none" stroke={P.skinShade} strokeWidth={10} opacity={0.55} />}
      {skin && <path d="M-520 -226 C-380 -300 -120 -336 120 -330 C300 -324 440 -296 510 -262 C500 -246 480 -240 460 -244 C340 -276 160 -296 -20 -290 C-200 -284 -360 -250 -490 -200 C-516 -196 -528 -210 -520 -226 Z" fill={P.hair} />}
      {skin && Array.from({length: 22}, (_, i) => {
        const x = -470 + i * 44;
        return <path key={i} d={`M${x} ${-232 - Math.sin(((i + 1) / 23) * Math.PI) * 70} l${30} ${-16}`} stroke={P.hair} strokeWidth={6} strokeLinecap="round" opacity={0.8} />;
      })}
      <g clipPath={`url(#${id}-al)`}>
        <rect x={-440} y={-240} width={880} height={440} fill={`url(#${id}-sc)`} />
        <circle cx={ix} cy={iy} r={ir} fill={`url(#${id}-ir)`} />
        {Array.from({length: 40}, (_, i) => {
          const a = (i / 40) * Math.PI * 2;
          return <line key={i} x1={ix + Math.cos(a) * ir * pupil * 1.05} y1={iy + Math.sin(a) * ir * pupil * 1.05} x2={ix + Math.cos(a) * ir * 0.95} y2={iy + Math.sin(a) * ir * 0.95} stroke="#FFFFFF" strokeWidth={2} opacity={0.18} />;
        })}
        <circle cx={ix} cy={iy} r={ir} fill="none" stroke={look.irisDark} strokeWidth={8} />
        <circle cx={ix} cy={iy} r={ir * pupil} fill="#05060D" />
        <ellipse cx={ix - 40} cy={iy - 44} rx={26} ry={18} fill="#FFFFFF" opacity={0.9} />
        <circle cx={ix + 36} cy={iy + 30} r={8} fill="#FFFFFF" opacity={0.6} />
        {/* the upper lid coming down over the eye */}
        <path d={`M-450 -260 H450 V0 L430 0 C270 ${lid} -270 ${lid} -430 0 L-450 0 Z`} fill={`url(#${id}-sk)`} />
        <path d={`M-430 0 C-270 ${lid} 270 ${lid} 430 0`} fill="none" stroke="#000000" strokeWidth={14} opacity={0.16} transform="translate(0 10)" />
      </g>
      <path d={`M-430 0 C-270 ${lid} 270 ${lid} 430 0`} fill="none" stroke="#2A1A14" strokeWidth={9} strokeLinecap="round" />
      <path d={`M-430 0 C-270 ${lo} 270 ${lo} 430 0`} fill="none" stroke="#2A1A14" strokeWidth={4} opacity={0.6} />
      {lashes}
    </g>
  );
};

// ------------------------------------------------------------------ the film strip (the brain's edit of what you see)

export type Cut = {i: number; drop: number; close: number};

/**
 * A horizontal film strip. Frame i's content comes from `cell(i, w, h)` (local to the frame's top-left).
 * `cut`: frame i drops out of the strip (drop 0..1), then the frames after it slide left to close the gap (close 0..1).
 */
export const FilmStrip: React.FC<{look: Look; id: string; x: number; y: number; n: number; fw?: number; fh?: number; cell: (i: number, w: number, h: number) => React.ReactNode; cuts?: Cut[]; reveal?: number}> = ({
  look, id, x, y, n, fw = 200, fh = 140, cell, cuts = [], reveal = 1,
}) => {
  const pitch = fw + 18, band = 30;
  const shiftOf = (i: number) => cuts.reduce((s, c) => s + (i > c.i ? c.close * pitch : 0), 0);
  const total = n * pitch + 18 - cuts.reduce((s, c) => s + c.close * pitch, 0);
  const shown = Math.max(0, Math.min(1, reveal));
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs><clipPath id={`${id}-rv`}><rect x={-10} y={-band - 20} width={(total + 20) * shown} height={fh + band * 2 + 400} /></clipPath></defs>
      <g clipPath={`url(#${id}-rv)`}>
        <rect x={0} y={-band} width={total} height={fh + band * 2} rx={10} fill={look.flat ? '#2B2346' : '#0A1022'} stroke={look.flat ? 'none' : look.line} strokeWidth={2} />
        {Array.from({length: n}, (_, i) => {
          const c = cuts.find((k) => k.i === i);
          const fx = 18 + i * pitch - shiftOf(i);
          const d = c ? c.drop : 0;
          if (c && c.drop >= 1) return null;
          return (
            <g key={i} transform={`translate(${fx} ${d * d * 260}) rotate(${d * 16} ${fw / 2} ${fh / 2})`} opacity={1 - d}>
              {[0, 1, 2].map((k) => (
                <g key={k}>
                  <rect x={10 + k * (fw / 3)} y={-band + 8} width={fw / 3 - 26} height={14} rx={4} fill={look.skyLow} opacity={0.9} />
                  <rect x={10 + k * (fw / 3)} y={fh + 8} width={fw / 3 - 26} height={14} rx={4} fill={look.skyLow} opacity={0.9} />
                </g>
              ))}
              <svg x={0} y={0} width={fw} height={fh} overflow="hidden">
                <rect x={0} y={0} width={fw} height={fh} fill={look.flat ? '#4C3A86' : '#101A3A'} />
                {cell(i, fw, fh)}
              </svg>
              <rect x={0} y={0} width={fw} height={fh} rx={4} fill="none" stroke={look.flat ? '#FFFFFF' : look.seenSoft} strokeWidth={2} opacity={0.35} />
            </g>
          );
        })}
      </g>
    </g>
  );
};

/** Scissors timing helper: snip at frame `a` (opens before, shuts on a). Returns {open, x-progress}. */
export const snip = (f: number, a: number) => {
  const approach = prog(f, a - 40, 30, ease.out);
  const open = f < a - 8 ? 0.2 + 0.8 * prog(f, a - 30, 18) : 1 - prog(f, a - 8, 8, ease.in);
  const leave = prog(f, a + 16, 24, ease.in);
  return {approach, open: Math.max(0, open), leave};
};
