import React from 'react';
import {C} from './theme';

/**
 * The tiny explorer who falls through the planet. A clean geometric silhouette with a cyan
 * rim light and a small amber visor, so it reads at any size. (x, y) is the feet position.
 */
export const Figure: React.FC<{x: number; y: number; scale?: number; rotate?: number; pose?: 'stand' | 'fall'; glow?: boolean}> = ({
  x, y, scale = 1, rotate = 0, pose = 'stand', glow = true,
}) => {
  const fall = pose === 'fall';
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      {glow && <ellipse cx={0} cy={-34} rx={34} ry={44} fill={C.cyan} opacity={0.12} />}
      <g fill={C.ink} stroke={C.cyan} strokeWidth={1.6} strokeLinejoin="round">
        {/* legs */}
        <path d={fall ? 'M-5 -26 L-14 -4 L-9 -2 L-1 -22 Z' : 'M-6 -26 L-7 0 L-1 0 L-1 -24 Z'} />
        <path d={fall ? 'M5 -26 L13 -6 L8 -3 L1 -22 Z' : 'M6 -26 L7 0 L1 0 L1 -24 Z'} />
        {/* body */}
        <rect x={-9} y={-52} width={18} height={30} rx={8} />
        {/* arms */}
        <path d={fall ? 'M-8 -48 L-24 -64 L-21 -67 L-6 -53 Z' : 'M-8 -48 L-14 -30 L-10 -28 L-5 -44 Z'} />
        <path d={fall ? 'M8 -48 L24 -64 L21 -67 L6 -53 Z' : 'M8 -48 L14 -30 L10 -28 L5 -44 Z'} />
        {/* head */}
        <circle cx={0} cy={-62} r={9} />
      </g>
      <rect x={-1} y={-66} width={7} height={4} rx={2} fill={C.amber} />
    </g>
  );
};
