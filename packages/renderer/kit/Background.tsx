import React, {useMemo} from 'react';
import {AbsoluteFill, random, useCurrentFrame} from 'remotion';
import {C, H, W} from './theme';

/** Deep-navy space backdrop: glow, star field, optional grid, vignette and film grain. */
export const Background: React.FC<{
  glowX?: number;
  glowY?: number;
  glowR?: number;
  stars?: number;
  grid?: boolean;
  drift?: number; // px per frame of slow star drift
}> = ({glowX = 0.5, glowY = 0.45, glowR = 0.7, stars = 260, grid = false, drift = 0.03}) => {
  const frame = useCurrentFrame();
  const field = useMemo(
    () =>
      Array.from({length: stars}, (_, i) => ({
        x: random(`sx${i}`) * W,
        y: random(`sy${i}`) * H,
        r: 0.4 + random(`sr${i}`) ** 3 * 1.8,
        a: 0.25 + random(`sa${i}`) * 0.6,
        tw: random(`st${i}`) * Math.PI * 2,
        depth: 0.3 + random(`sd${i}`) * 0.7,
      })),
    [stars],
  );
  return (
    <AbsoluteFill style={{backgroundColor: C.bg0}}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>
        <defs>
          <radialGradient id="bg-glow" cx={glowX} cy={glowY} r={glowR}>
            <stop offset="0" stopColor={C.bg2} />
            <stop offset="0.45" stopColor={C.bg1} />
            <stop offset="1" stopColor={C.bg0} />
          </radialGradient>
          <radialGradient id="bg-vignette" cx="0.5" cy="0.5" r="0.75">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.65" />
          </radialGradient>
          <pattern id="bg-grid" width="60" height="60" patternUnits="userSpaceOnUse">
            <path d="M60 0H0V60" fill="none" stroke={C.grid} strokeWidth="1" opacity="0.5" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#bg-glow)" />
        {grid && <rect width={W} height={H} fill="url(#bg-grid)" opacity="0.35" />}
        {field.map((s, i) => {
          const tw = 0.75 + 0.25 * Math.sin(frame * 0.05 + s.tw);
          const x = (s.x - frame * drift * s.depth + W) % W;
          return <circle key={i} cx={x} cy={s.y} r={s.r} fill={C.ink} opacity={s.a * tw} />;
        })}
        <rect width={W} height={H} fill="url(#bg-vignette)" />
      </svg>
      <Grain />
    </AbsoluteFill>
  );
};

/** Subtle animated film grain, so flat gradients never band. */
export const Grain: React.FC<{opacity?: number}> = ({opacity = 0.07}) => {
  const frame = useCurrentFrame();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute', mixBlendMode: 'overlay', opacity}}>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 24} stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width={W} height={H} filter="url(#grain)" />
    </svg>
  );
};
