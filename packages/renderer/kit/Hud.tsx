import React from 'react';
import {C, FONT} from './theme';

/** A small monospace readout: tiny label above a big value. Drawn in SVG coordinates. */
export const Readout: React.FC<{
  x: number;
  y: number;
  label: string;
  value: string;
  unit?: string;
  color?: string;
  size?: number;
  align?: 'start' | 'middle' | 'end';
}> = ({x, y, label, value, unit, color = C.cyan, size = 44, align = 'start'}) => (
  <g>
    <text x={x} y={y} fill={C.inkFaint} fontFamily={FONT.mono} fontWeight={500} fontSize={size * 0.32} letterSpacing={size * 0.08} textAnchor={align}>
      {label}
    </text>
    <text x={x} y={y + size * 1.05} fill={color} fontFamily={FONT.mono} fontWeight={700} fontSize={size} textAnchor={align}>
      {value}
      {unit && (
        <tspan fill={C.inkDim} fontWeight={500} fontSize={size * 0.5} dx={size * 0.18}>
          {unit}
        </tspan>
      )}
    </text>
  </g>
);

/** Corner brackets that frame a HUD panel. */
export const Brackets: React.FC<{x: number; y: number; w: number; h: number; len?: number; color?: string; op?: number}> = ({
  x, y, w, h, len = 18, color = C.cyan, op = 0.6,
}) => (
  <g stroke={color} strokeWidth={2} fill="none" opacity={op} strokeLinecap="round">
    <path d={`M${x} ${y + len}V${y}H${x + len}`} />
    <path d={`M${x + w - len} ${y}H${x + w}V${y + len}`} />
    <path d={`M${x + w} ${y + h - len}V${y + h}H${x + w - len}`} />
    <path d={`M${x + len} ${y + h}H${x}V${y + h - len}`} />
  </g>
);

/** Label with a leader line pointing at (px, py). */
export const Callout: React.FC<{
  px: number;
  py: number;
  tx: number;
  ty: number;
  title: string;
  sub?: string;
  color?: string;
  align?: 'start' | 'end';
}> = ({px, py, tx, ty, title, sub, color = C.cyan, align = 'start'}) => {
  const elbow = align === 'start' ? tx - 16 : tx + 16;
  return (
    <g>
      <circle cx={px} cy={py} r={5} fill={color} />
      <circle cx={px} cy={py} r={11} fill="none" stroke={color} strokeWidth={1.5} opacity={0.5} />
      <path d={`M${px} ${py}L${elbow} ${ty - 10}H${tx + (align === 'start' ? -4 : 4)}`} fill="none" stroke={color} strokeWidth={1.5} opacity={0.8} />
      <text x={tx} y={ty - 2} fill={C.ink} fontFamily={FONT.display} fontWeight={800} fontSize={30} letterSpacing={1.5} textAnchor={align}>
        {title}
      </text>
      {sub && (
        <text x={tx} y={ty + 30} fill={C.inkDim} fontFamily={FONT.mono} fontWeight={500} fontSize={20} textAnchor={align}>
          {sub}
        </text>
      )}
    </g>
  );
};

/** Big caption line at the top or bottom of frame. */
export const Caption: React.FC<{x: number; y: number; children: React.ReactNode; size?: number; color?: string; align?: 'start' | 'middle' | 'end'}> = ({
  x, y, children, size = 40, color = C.ink, align = 'middle',
}) => (
  <text x={x} y={y} fill={color} fontFamily={FONT.display} fontWeight={700} fontSize={size} textAnchor={align} letterSpacing={0.5}>
    {children}
  </text>
);
