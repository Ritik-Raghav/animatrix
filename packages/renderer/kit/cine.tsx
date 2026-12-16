// Cinematic building blocks (v2 look): parallax space, textured Earth, kinetic numbers, speed lines,
// motion blur, transitions and layout zones. All drawn in the 1920×1080 SVG design space.
import React, {useMemo} from 'react';
import {AbsoluteFill, Img, random, staticFile, useCurrentFrame} from 'remotion';
import {C, EARTH, FONT, H, W} from './theme';

// ------------------------------------------------------------------ layout zones (text lives only here)

/** Diagrams live in STAGE; prose and readouts live in PANEL; one headline in TITLE; one line in CAPTION. */
export const Z = {
  STAGE: {x0: 80, y0: 150, x1: 1150, y1: 960},
  PANEL: {x0: 1220, y0: 170, x1: 1840, y1: 940},
  TITLE: {y: 110},
  CAPTION: {y: 1010},
};

// ------------------------------------------------------------------ parallax space

/** Deep space with three parallax star layers, a slow nebula and drifting dust. camX/camY: camera offset (px). */
export const SpaceBG: React.FC<{camX?: number; camY?: number; zoom?: number; glowX?: number; glowY?: number; hue?: 'blue' | 'warm'; dust?: boolean}> = ({
  camX = 0, camY = 0, zoom = 1, glowX = 0.5, glowY = 0.5, hue = 'blue', dust = true,
}) => {
  const f = useCurrentFrame();
  const layers = useMemo(
    () =>
      [0.15, 0.35, 0.7].map((depth, li) =>
        Array.from({length: [260, 120, 40][li]}, (_, i) => ({
          x: random(`L${li}x${i}`) * W * 1.4 - W * 0.2,
          y: random(`L${li}y${i}`) * H * 1.4 - H * 0.2,
          r: [0.6, 1.0, 1.7][li] * (0.6 + random(`L${li}r${i}`) * 0.8),
          tw: random(`L${li}t${i}`) * 6.28,
          depth,
        })),
      ),
    [],
  );
  return (
    <AbsoluteFill style={{backgroundColor: C.bg0}}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>
        <defs>
          <radialGradient id="sbg-glow" cx={glowX} cy={glowY} r="0.75">
            <stop offset="0" stopColor={C.bg2} stopOpacity="0.9" />
            <stop offset="0.5" stopColor={C.bg1} />
            <stop offset="1" stopColor={C.bg0} />
          </radialGradient>
          <radialGradient id="sbg-vig" cx="0.5" cy="0.5" r="0.75">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.7" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill="url(#sbg-glow)" />
      </svg>
      {/* the nebula: a pre-rendered seamless texture (an SVG turbulence filter here left a tile seam) */}
      <Img src={staticFile(`textures/nebula-${hue === 'warm' ? 'warm' : 'blue'}.png`)} style={{
        position: 'absolute', opacity: 0.22,
        left: `${((-200 - camX * 0.05 - f * 0.08) / W) * 100}%`, top: `${((-200 - camY * 0.05) / H) * 100}%`,
        width: `${((W + 400) / W) * 100}%`, height: `${((H + 400) / H) * 100}%`,
      }} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>
        {layers.map((stars, li) => (
          <g key={li} transform={`translate(${W / 2} ${H / 2}) scale(${1 + (zoom - 1) * stars[0].depth}) translate(${-W / 2 - camX * stars[0].depth - f * 0.05 * stars[0].depth} ${-H / 2 - camY * stars[0].depth})`}>
            {stars.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={li === 2 && i % 7 === 0 ? C.cyanSoft : C.ink}
                opacity={(0.35 + 0.45 * s.depth) * (0.75 + 0.25 * Math.sin(f * 0.05 + s.tw))} />
            ))}
          </g>
        ))}
        {dust && Array.from({length: 26}, (_, i) => {
          const sp = 0.25 + random(`d${i}`) * 0.6;
          const x = ((random(`dx${i}`) * W * 1.2 - f * sp - camX * 1.2) % (W * 1.2) + W * 1.2) % (W * 1.2) - W * 0.1;
          const y = random(`dy${i}`) * H + Math.sin(f / 90 + i) * 14 - camY * 1.2;
          return <circle key={i} cx={x} cy={y} r={1.5 + random(`dr${i}`) * 2.5} fill={C.cyanSoft} opacity={0.08 + random(`do${i}`) * 0.1} />;
        })}
        <rect width={W} height={H} fill="url(#sbg-vig)" />
      </svg>
      <FilmGrain />
    </AbsoluteFill>
  );
};

export const FilmGrain: React.FC<{opacity?: number}> = ({opacity = 0.06}) => {
  const f = useCurrentFrame();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute', mixBlendMode: 'overlay', opacity, pointerEvents: 'none'}}>
      <filter id="fg">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={f % 30} stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width={W} height={H} filter="url(#fg)" />
    </svg>
  );
};

// ------------------------------------------------------------------ textured Earth cross-section

/** Earth cut in half, to scale, with granular mantle, swirling liquid core, rim light and core glow. */
export const EarthV2: React.FC<{cx: number; cy: number; r: number; id: string; t?: number; reveal?: [number, number, number]; obstacle?: boolean}> = ({
  cx, cy, r, id, t = 0, reveal = [1, 1, 1], obstacle = true,
}) => {
  const rc = EARTH.crustDraw * r, rCmb = (EARTH.cmb / EARTH.R) * r, rIcb = (EARTH.icb / EARTH.R) * r;
  const [m, o, ic] = reveal;
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-halo`}><stop offset="0.82" stopColor={C.cyan} stopOpacity="0.32" /><stop offset="1" stopColor={C.cyan} stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}-man`} cx="0.42" cy="0.38">
          <stop offset={rCmb / rc} stopColor="#F07A34" /><stop offset="0.8" stopColor="#C9481E" /><stop offset="1" stopColor="#8E2A14" />
        </radialGradient>
        <radialGradient id={`${id}-out`} cx="0.45" cy="0.4"><stop offset={rIcb / rCmb} stopColor="#FFC25A" /><stop offset="1" stopColor="#E8862C" /></radialGradient>
        <radialGradient id={`${id}-in`} cx="0.4" cy="0.35"><stop offset="0" stopColor="#FFFDF4" /><stop offset="0.55" stopColor="#FFEBB4" /><stop offset="1" stopColor="#FFC96E" /></radialGradient>
        <radialGradient id={`${id}-cg`}><stop offset="0" stopColor={C.amberHot} stopOpacity="0.6" /><stop offset="1" stopColor={C.amber} stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}-shade`} cx="0.35" cy="0.3" r="0.8"><stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.45" /></radialGradient>
        <filter id={`${id}-gran`} filterUnits="userSpaceOnUse" x={cx - r} y={cy - r} width={2 * r} height={2 * r}>
          <feTurbulence type="fractalNoise" baseFrequency={0.9 / Math.max(1, r / 300)} numOctaves="3" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.05  0 0 0 0 0.02  0 0 0 1.1 -0.45" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={`${id}-swirl`} filterUnits="userSpaceOnUse" x={cx - rCmb} y={cy - rCmb} width={2 * rCmb} height={2 * rCmb}>
          <feTurbulence type="turbulence" baseFrequency={1.6 / Math.max(1, r / 300) / 100 * 2} numOctaves="2" seed="9" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.92  0 0 0 0 0.7  0 0 0 1.4 -0.4" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <clipPath id={`${id}-mclip`}><circle cx={cx} cy={cy} r={rc} /></clipPath>
      </defs>
      <circle cx={cx} cy={cy} r={r * 1.2} fill={`url(#${id}-halo)`} />
      <circle cx={cx} cy={cy} r={r} fill="#4F83C6" data-obstacle={obstacle ? 'earth' : undefined} data-obstacle-kind="circle" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#8FC0F5" strokeWidth={Math.max(2, r * 0.008)} />
      <g opacity={m}>
        <circle cx={cx} cy={cy} r={rc} fill={`url(#${id}-man)`} />
        <g clipPath={`url(#${id}-mclip)`}>
          <circle cx={cx} cy={cy} r={rc} fill="#fff" filter={`url(#${id}-gran)`} opacity={0.55} transform={`rotate(${t * 2} ${cx} ${cy})`} />
        </g>
      </g>
      <circle cx={cx} cy={cy} r={rc} fill={C.bg1} opacity={1 - m} />
      <circle cx={cx} cy={cy} r={rCmb * 1.4} fill={`url(#${id}-cg)`} opacity={o} />
      <g opacity={o}>
        <circle cx={cx} cy={cy} r={rCmb} fill={`url(#${id}-out)`} />
        <circle cx={cx} cy={cy} r={rCmb} fill="#fff" filter={`url(#${id}-swirl)`} opacity={0.35} transform={`rotate(${-t * 12} ${cx} ${cy})`} />
      </g>
      <circle cx={cx} cy={cy} r={rCmb} fill={C.bg1} opacity={(1 - o) * m} />
      <g opacity={ic}>
        <circle cx={cx} cy={cy} r={rIcb * (1.5 + 0.08 * Math.sin(t * 2))} fill={`url(#${id}-cg)`} />
        <circle cx={cx} cy={cy} r={rIcb} fill={`url(#${id}-in)`} />
      </g>
      <circle cx={cx} cy={cy} r={rIcb} fill={C.bg1} opacity={(1 - ic) * o} />
      <g fill="none" stroke="#000" strokeOpacity={0.22} strokeWidth={Math.max(1.5, r * 0.005)}>
        <circle cx={cx} cy={cy} r={rc} /><circle cx={cx} cy={cy} r={rCmb} /><circle cx={cx} cy={cy} r={rIcb} />
      </g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-shade)`} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.cyanSoft} strokeWidth={Math.max(2, r * 0.007)} opacity={0.9} />
    </g>
  );
};

// ------------------------------------------------------------------ kinetic typography

/** A number that slams in: scale + blur → sharp, flash ring, tiny shake. p = frames since the cue. */
export const SlamText: React.FC<{x: number; y: number; text: string; p: number; size?: number; color?: string; anchor?: 'start' | 'middle' | 'end'; id: string}> = ({
  x, y, text, p, size = 160, color = C.amber, anchor = 'middle', id,
}) => {
  if (p < 0) return null;
  const k = Math.min(1, p / 10);
  const s = 1 + (1 - k) ** 3 * 0.22;
  const blur = (1 - k) * 14;
  const shake = p < 14 ? Math.sin(p * 2.6) * (14 - p) * 0.5 : 0;
  const ring = Math.min(1, p / 26);
  return (
    <g transform={`translate(${x + shake} ${y})`}>
      <defs>
        <filter id={`${id}-b`} filterUnits="userSpaceOnUse" x={-3000} y={-3000} width={6000} height={6000}>
          <feGaussianBlur stdDeviation={blur} />
        </filter>
        <filter id={`${id}-g`} filterUnits="userSpaceOnUse" x={-3000} y={-3000} width={6000} height={6000}>
          <feGaussianBlur stdDeviation={size * 0.09} result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {ring < 1 && <ellipse cx={anchor === 'middle' ? 0 : anchor === 'end' ? -size * text.length * 0.3 : size * text.length * 0.3} cy={-size * 0.35}
        rx={size * (1 + ring * 3)} ry={size * 0.6 * (1 + ring * 3)} fill="none" stroke={color} strokeWidth={4 * (1 - ring)} opacity={(1 - ring) * 0.8} />}
      <g transform={`scale(${s})`} filter={blur > 0.3 ? `url(#${id}-b)` : `url(#${id}-g)`} opacity={Math.min(1, p / 4)}>
        <text x={0} y={0} fill={color} fontFamily={FONT.mono} fontWeight={700} fontSize={size} textAnchor={anchor}>{text}</text>
      </g>
    </g>
  );
};

// ------------------------------------------------------------------ speed lines + motion blur

/** Streaks rushing past a point (the faller's frame of reference). speed 0..1. */
export const SpeedLines: React.FC<{x: number; y: number; w: number; h: number; speed: number; dir?: 1 | -1; color?: string}> = ({x, y, w, h, speed, dir = 1, color = C.cyanSoft}) => {
  const f = useCurrentFrame();
  if (speed <= 0.02) return null;
  return (
    <g opacity={Math.min(1, speed * 1.4)}>
      {Array.from({length: 22}, (_, i) => {
        const lx = x - w / 2 + random(`sl${i}`) * w;
        const len = (40 + random(`sll${i}`) * 120) * speed;
        const vy = (18 + random(`slv${i}`) * 30) * speed;
        const yy = y - h / 2 + ((((random(`sly${i}`) * h - dir * f * vy) % h) + h) % h);
        return <line key={i} x1={lx} y1={yy} x2={lx} y2={yy + dir * len} stroke={color} strokeWidth={1.5 + random(`slw${i}`) * 1.5} strokeLinecap="round" opacity={0.25 + random(`slo${i}`) * 0.4} />;
      })}
    </g>
  );
};

/** Directional blur filter for fast-moving elements. */
export const MotionBlurFilter: React.FC<{id: string; vx: number; vy: number}> = ({id, vx, vy}) => (
  <filter id={id} filterUnits="userSpaceOnUse" x={-3000} y={-3000} width={9000} height={9000}>
    <feGaussianBlur stdDeviation={`${Math.min(30, Math.abs(vx) * 0.35)} ${Math.min(30, Math.abs(vy) * 0.35)}`} />
  </filter>
);

// ------------------------------------------------------------------ transitions

/** Wipe the incoming scene in behind a glowing vertical "tunnel line". p: 0→1. */
export const TunnelWipe: React.FC<{p: number; children: React.ReactNode}> = ({p, children}) => {
  if (p <= 0) return null;
  if (p >= 1) return <>{children}</>;
  const x = p * 100;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{clipPath: `inset(0 ${100 - x}% 0 0)`}}>{children}</AbsoluteFill>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>
        <defs>
          <linearGradient id="tw-g" x1="0" x2="1"><stop offset="0" stopColor={C.cyan} stopOpacity="0" /><stop offset="1" stopColor={C.cyanSoft} stopOpacity="0.9" /></linearGradient>
        </defs>
        <rect x={(x / 100) * W - 220} y={0} width={220} height={H} fill="url(#tw-g)" opacity={0.35} />
        <rect x={(x / 100) * W - 3} y={0} width={6} height={H} fill={C.cyanSoft} />
      </svg>
    </AbsoluteFill>
  );
};

/** Iris reveal from a point. p: 0→1. */
export const Iris: React.FC<{p: number; x?: number; y?: number; children: React.ReactNode}> = ({p, x = 50, y = 50, children}) => {
  if (p <= 0) return null;
  if (p >= 1) return <>{children}</>;
  return <AbsoluteFill style={{clipPath: `circle(${p * 120}% at ${x}% ${y}%)`}}>{children}</AbsoluteFill>;
};
