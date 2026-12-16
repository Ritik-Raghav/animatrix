// Shared drawing helpers for animated scenes.
import React from 'react';
import {C, FONT} from './theme';

/** Bloom glow in user space (works on perfectly vertical/horizontal lines too). */
export const Glow: React.FC<{id: string; std?: number}> = ({id, std = 7}) => (
  <filter id={id} filterUnits="userSpaceOnUse" x={-4000} y={-4000} width={12000} height={12000}>
    <feGaussianBlur stdDeviation={std} result="b" />
    <feMerge>
      <feMergeNode in="b" />
      <feMergeNode in="SourceGraphic" />
    </feMerge>
  </filter>
);

/** A tunnel channel from a to b, drawn up to t (0..1). */
export const Channel: React.FC<{a: [number, number]; b: [number, number]; t: number; color?: string; w?: number; glowId?: string}> = ({
  a, b, t, color = C.cyan, w = 8, glowId,
}) => {
  if (t <= 0) return null;
  const ex = a[0] + (b[0] - a[0]) * t, ey = a[1] + (b[1] - a[1]) * t;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = (-(b[1] - a[1]) / d) * w, ny = ((b[0] - a[0]) / d) * w;
  return (
    <g>
      <line x1={a[0]} y1={a[1]} x2={ex} y2={ey} stroke={C.bg0} strokeWidth={w * 2} />
      <line x1={a[0]} y1={a[1]} x2={ex} y2={ey} stroke={color} strokeWidth={w * 2} opacity={0.14} />
      <line x1={a[0] + nx} y1={a[1] + ny} x2={ex + nx} y2={ey + ny} stroke={color} strokeWidth={2.5} />
      <line x1={a[0] - nx} y1={a[1] - ny} x2={ex - nx} y2={ey - ny} stroke={color} strokeWidth={2.5} />
      {t < 1 && <circle cx={ex} cy={ey} r={w * 1.3} fill={color} opacity={0.9} filter={glowId ? `url(#${glowId})` : undefined} />}
    </g>
  );
};

/** Arrow from a to b (open head). */
export const Arrow: React.FC<{a: [number, number]; b: [number, number]; color?: string; w?: number; head?: number; op?: number}> = ({
  a, b, color = C.inkDim, w = 3, head = 12, op = 1,
}) => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d < 1) return null;
  const ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
  const h = Math.min(head, d * 0.6);
  const p1 = [b[0] - ux * h - uy * h * 0.55, b[1] - uy * h + ux * h * 0.55];
  const p2 = [b[0] - ux * h + uy * h * 0.55, b[1] - uy * h - ux * h * 0.55];
  return (
    <g opacity={op} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <line x1={a[0]} y1={a[1]} x2={b[0] - ux * w} y2={b[1] - uy * w} />
      <path d={`M${p1[0]} ${p1[1]} L${b[0]} ${b[1]} L${p2[0]} ${p2[1]}`} />
    </g>
  );
};

/** Small rounded badge with mono text. */
export const Badge: React.FC<{x: number; y: number; text: string; color?: string; s?: number; size?: number}> = ({x, y, text, color = C.amber, s = 1, size = 24}) => {
  const w = text.length * size * 0.62 + size * 1.4;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} data-plate="1">
      <rect x={-w / 2} y={-size} width={w} height={size * 2} rx={size} fill={C.bg0} stroke={color} strokeWidth={2.2} />
      <text x={0} y={size * 0.36} fill={color} fontFamily={FONT.mono} fontWeight={700} fontSize={size} textAnchor="middle">{text}</text>
    </g>
  );
};

/** Text label in mono caps. */
export const Tag: React.FC<{x: number; y: number; children: React.ReactNode; color?: string; size?: number; anchor?: 'start' | 'middle' | 'end'; op?: number}> = ({
  x, y, children, color = C.inkFaint, size = 20, anchor = 'start', op = 1,
}) => (
  <text x={x} y={y} fill={color} fontFamily={FONT.mono} fontWeight={500} fontSize={size} letterSpacing={size * 0.15} textAnchor={anchor} opacity={op}>
    {children}
  </text>
);

/** Display headline. */
export const Head: React.FC<{x: number; y: number; children: React.ReactNode; size?: number; color?: string; anchor?: 'start' | 'middle' | 'end'; op?: number; weight?: number}> = ({
  x, y, children, size = 46, color = C.ink, anchor = 'start', op = 1, weight = 800,
}) => (
  <text x={x} y={y} fill={color} fontFamily={FONT.display} fontWeight={weight} fontSize={size} textAnchor={anchor} opacity={op}>
    {children}
  </text>
);
