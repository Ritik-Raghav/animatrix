// Shared art for "You've Never Seen the Present". Every piece takes a Look (look.ts) so both looks are like for like.
// Drawn in the 1920×1080 SVG space. Glow only on light sources, beams and signals; big text stays crisp.
import React from 'react';
import {random} from 'remotion';
import {Human, Look as HumanLook, SeatedBack} from '../../shared/Human';
import type {Look} from './look';

export const W = 1920, H = 1080;

export const Svg: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>{children}</svg>
);

/** Glow for light sources (neon look). The filter region is huge so the blur is never clipped into a box (lesson 16). */
export const GlowF: React.FC<{id: string; std: number; k?: number}> = ({id, std, k = 1.3}) => (
  <filter id={id} filterUnits="userSpaceOnUse" x={-1000} y={-1000} width={4000} height={3200}>
    <feGaussianBlur stdDeviation={std} result="b" />
    <feComponentTransfer in="b" result="bb"><feFuncA type="linear" slope={k} /></feComponentTransfer>
    <feMerge><feMergeNode in="bb" /><feMergeNode in="SourceGraphic" /></feMerge>
  </filter>
);

/** Soft drop shadow (flat look): a small offset blur under shapes. */
export const ShadowF: React.FC<{id: string; color: string; dy?: number; std?: number; op?: number}> = ({id, color, dy = 10, std = 8, op = 0.35}) => (
  <filter id={id} filterUnits="userSpaceOnUse" x={-1000} y={-1000} width={4000} height={3200}>
    <feGaussianBlur in="SourceAlpha" stdDeviation={std} />
    <feOffset dy={dy} result="o" />
    <feFlood floodColor={color} floodOpacity={op} />
    <feComposite in2="o" operator="in" />
    <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
  </filter>
);

/** A four-pointed sparkle (flat look). */
export const Sparkle: React.FC<{x: number; y: number; s: number; color?: string; op?: number}> = ({x, y, s, color = '#FFFFFF', op = 1}) => (
  <path d={`M${x} ${y - s} Q${x + s * 0.14} ${y - s * 0.14} ${x + s} ${y} Q${x + s * 0.14} ${y + s * 0.14} ${x} ${y + s} Q${x - s * 0.14} ${y + s * 0.14} ${x - s} ${y} Q${x - s * 0.14} ${y - s * 0.14} ${x} ${y - s} Z`} fill={color} opacity={op} />
);

/** Night sky: gradient, stars (and sparkles in the flat look), a horizon glow. */
export const Sky: React.FC<{look: Look; id: string; y0?: number; y1?: number; x0?: number; x1?: number; stars?: number; horizon?: number}> = ({
  look, id, y0 = 0, y1 = H, x0 = 0, x1 = W, stars = 160, horizon = 0.85,
}) => (
  <g>
    <defs>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={look.skyTop} />
        <stop offset="0.55" stopColor={look.skyMid} />
        <stop offset="0.9" stopColor={look.skyLow} />
        <stop offset="1" stopColor={look.horizon} />
      </linearGradient>
      <radialGradient id={`${id}-hz`} cx="0.5" cy="1" r="0.75">
        <stop offset="0" stopColor={look.horizon} stopOpacity={look.flat ? 0.7 : 0.35} />
        <stop offset="1" stopColor={look.horizon} stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={`url(#${id}-sky)`} />
    <rect x={x0} y={y0 + (y1 - y0) * (1 - horizon * 0.6)} width={x1 - x0} height={(y1 - y0) * horizon * 0.6} fill={`url(#${id}-hz)`} />
    {Array.from({length: stars}, (_, i) => {
      const x = x0 + random(`${id}x${i}`) * (x1 - x0), y = y0 + random(`${id}y${i}`) ** 1.4 * (y1 - y0) * 0.8;
      const r = 0.7 + random(`${id}r${i}`) ** 3 * (look.flat ? 3.2 : 2.2);
      const c = look.flat ? ['#FFFFFF', '#BFEFFF', '#FFD3EC'][Math.floor(random(`${id}c${i}`) * 3)] : ['#FFFFFF', '#BFE9FF', '#FFE2B8'][Math.floor(random(`${id}c${i}`) * 3)];
      return <circle key={i} cx={x} cy={y} r={r} fill={c} opacity={0.35 + random(`${id}o${i}`) * 0.6} />;
    })}
    {look.flat && Array.from({length: 7}, (_, i) => (
      <Sparkle key={`sp${i}`} x={x0 + random(`${id}sx${i}`) * (x1 - x0)} y={y0 + random(`${id}sy${i}`) * (y1 - y0) * 0.55} s={7 + random(`${id}ss${i}`) * 10} op={0.9} />
    ))}
  </g>
);

/** Three layers of rolling hills with a lit rim on each crest. */
export const Hills: React.FC<{look: Look; id: string; y: number; seed?: number}> = ({look, id, y, seed = 1}) => {
  const ridge = (base: number, amp: number, k: number, ph: number) => {
    let d = `M0 ${H} L0 ${base}`;
    for (let x = 0; x <= W; x += 40) d += ` L${x} ${base - amp * (0.55 * Math.sin(x / (210 * k) + ph) + 0.45 * Math.sin(x / (95 * k) + ph * 2.3))}`;
    return d + ` L${W} ${H} Z`;
  };
  const rim = look.flat ? look.horizon : look.seen;
  return (
    <g>
      <path d={ridge(y - 70, 60, 1.6, seed)} fill={look.hillFar} />
      <path d={ridge(y - 70, 60, 1.6, seed)} fill="none" stroke={rim} strokeWidth={2} opacity={look.flat ? 0.5 : 0.25} />
      <path d={ridge(y - 20, 45, 1.1, seed + 2)} fill={look.hillMid} />
      <path d={ridge(y - 20, 45, 1.1, seed + 2)} fill="none" stroke={rim} strokeWidth={2} opacity={look.flat ? 0.35 : 0.2} />
      <path d={ridge(y + 35, 30, 0.8, seed + 5)} fill={look.hillNear} />
    </g>
  );
};

/** The ball, in the video's three meanings: real (now), seen (a late ghost), predicted (the brain's guess). */
export const Ball: React.FC<{look: Look; id: string; x: number; y: number; r: number; kind: 'real' | 'seen' | 'pred'; dx?: number; dy?: number}> = ({
  look, id, x, y, r, kind, dx = -1, dy = 0,
}) => {
  const n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
  const fx = (
    <defs>
      {look.glow && <GlowF id={`${id}-g`} std={kind === 'real' ? 12 : 8} />}
      {look.flat && <ShadowF id={`${id}-sh`} color={look.shadow} dy={8} std={6} op={0.4} />}
    </defs>
  );
  if (kind === 'pred') {
    return (
      <g>
        {fx}
        <circle cx={x} cy={y} r={r} fill={look.edit} opacity={0.12} />
        <circle cx={x} cy={y} r={r} fill="none" stroke={look.edit} strokeWidth={4} strokeDasharray="10 8" />
        {look.glow && <circle cx={x} cy={y} r={r} fill="none" stroke={look.edit} strokeWidth={4} strokeDasharray="10 8" filter={`url(#${id}-g)`} opacity={0.7} />}
      </g>
    );
  }
  if (kind === 'seen') {
    return (
      <g opacity={0.85}>
        {fx}
        <defs>
          <linearGradient id={`${id}-tr`} x1={x - ux * r * 3.2} y1={y - uy * r * 3.2} x2={x} y2={y} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={look.seen} stopOpacity="0" />
            <stop offset="1" stopColor={look.seen} stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <path d={`M${x - ux * r * 3.2 - uy * r * 0.35} ${y - uy * r * 3.2 + ux * r * 0.35} L${x - uy * r * 0.8} ${y + ux * r * 0.8} L${x + uy * r * 0.8} ${y - ux * r * 0.8} L${x - ux * r * 3.2 + uy * r * 0.35} ${y - uy * r * 3.2 - ux * r * 0.35} Z`} fill={`url(#${id}-tr)`} />
        <circle cx={x} cy={y} r={r} fill={look.seen} opacity={0.45} />
        <circle cx={x} cy={y} r={r} fill="none" stroke={look.seenSoft} strokeWidth={3} opacity={0.9} />
      </g>
    );
  }
  return (
    <g>
    {fx}
    <g filter={look.glow ? `url(#${id}-g)` : look.flat ? `url(#${id}-sh)` : undefined}>
      <defs>
        <radialGradient id={`${id}-ball`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={look.realHot} />
          <stop offset="0.45" stopColor={look.real} />
          <stop offset="1" stopColor={look.flat ? '#D9762E' : '#B8641A'} />
        </radialGradient>
      </defs>
      <circle cx={x} cy={y} r={r} fill={`url(#${id}-ball)`} />
      {/* seam */}
      <path d={`M${x - r * 0.75} ${y - r * 0.55} Q${x} ${y - r * 0.05} ${x + r * 0.75} ${y - r * 0.55}`} fill="none" stroke="#FFFFFF" strokeWidth={r * 0.08} opacity={0.55} />
      <path d={`M${x - r * 0.75} ${y + r * 0.55} Q${x} ${y + r * 0.05} ${x + r * 0.75} ${y + r * 0.55}`} fill="none" stroke="#FFFFFF" strokeWidth={r * 0.08} opacity={0.4} />
      <circle cx={x} cy={y} r={r} fill="none" stroke={look.realHot} strokeWidth={2.5} opacity={0.8} />
    </g>
    </g>
  );
};

/** The lag counter: the one number that stays on screen on the journey. */
export const LagCounter: React.FC<{look: Look; x: number; y: number; value: string; unit?: string; label?: string; size?: number}> = ({
  look, x, y, value, unit = 's', label = 'DELAY', size = 46,
}) => (
  <g data-plate="1">
    <rect x={x} y={y} width={Math.max(size * 6.6, label.length * size * (look.name === 'neon' ? 0.29 : 0.25) + size * 1.4)} height={size * 1.95} rx={look.flat ? size * 0.5 : 12} fill={look.panel} opacity={look.flat ? 0.88 : 0.8}
      stroke={look.flat ? 'none' : look.seen} strokeWidth={1.8} />
    <text x={x + size * 0.55} y={y + size * 0.72} fill={look.inkDim} fontFamily={look.counterFont} fontWeight={700} fontSize={size * 0.34} letterSpacing={size * 0.08}>{label}</text>
    <text x={x + size * 0.55} y={y + size * 1.6} fill={look.seen} fontFamily={look.counterFont} fontWeight={look.counterWeight} fontSize={size}>
      {value}<tspan fill={look.inkDim} fontSize={size * 0.5} dx={10}>{unit}</tspan>
    </text>
  </g>
);

/** The route strip: eye → optic nerve → relay → back of the head, with a marker at progress p (0..1). */
export const RouteStrip: React.FC<{look: Look; id: string; y: number; p: number; x0?: number; x1?: number}> = ({look, id, y, p, x0 = 430, x1 = 1490}) => {
  const stops = [
    {u: 0, name: 'EYE'}, {u: 0.36, name: 'OPTIC NERVE'}, {u: 0.66, name: 'RELAY'}, {u: 1, name: 'BACK OF THE HEAD'},
  ];
  const X = (u: number) => x0 + (x1 - x0) * u;
  return (
    <g>
      <defs>{look.glow && <GlowF id={`${id}-g`} std={7} />}</defs>
      <line x1={x0} y1={y} x2={x1} y2={y} stroke={look.line} strokeWidth={6} strokeLinecap="round" opacity={0.8} />
      <line x1={x0} y1={y} x2={X(p)} y2={y} stroke={look.seen} strokeWidth={6} strokeLinecap="round" filter={look.glow ? `url(#${id}-g)` : undefined} />
      {stops.map((s) => (
        <g key={s.name}>
          <circle cx={X(s.u)} cy={y} r={11} fill={s.u <= p ? look.seen : look.panel} stroke={look.seen} strokeWidth={3} />
          <text x={X(s.u)} y={y + 42} fill={s.u <= p ? look.ink : look.inkDim} fontFamily={look.display} fontWeight={700} fontSize={19} letterSpacing={2.5} textAnchor="middle">{s.name}</text>
        </g>
      ))}
      <circle cx={X(p)} cy={y} r={17} fill={look.seenSoft} opacity={0.9} filter={look.glow ? `url(#${id}-g)` : undefined} />
    </g>
  );
};

/** A lamp with a shade and a pool of warm light. */
export const Lamp: React.FC<{look: Look; id: string; x: number; y: number}> = ({look, id, x, y}) => (
  <g>
    <defs>
      {look.glow && <GlowF id={`${id}-g`} std={10} />}
      <radialGradient id={`${id}-pool`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor={look.lamp} stopOpacity={look.flat ? 0.55 : 0.4} />
        <stop offset="1" stopColor={look.lamp} stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx={x} cy={y + 60} rx={520} ry={420} fill={`url(#${id}-pool)`} />
    <rect x={x - 6} y={y + 40} width={12} height={250} fill={look.furniture} />
    <ellipse cx={x} cy={y + 292} rx={60} ry={12} fill={look.furniture} />
    <path d={`M${x - 85} ${y + 45} L${x - 55} ${y - 60} H${x + 55} L${x + 85} ${y + 45} Z`} fill={look.flat ? '#FFD89A' : '#3A2A12'} />
    <path d={`M${x - 85} ${y + 45} L${x - 55} ${y - 60} H${x + 55} L${x + 85} ${y + 45} Z`} fill={look.lamp} opacity={look.flat ? 0.35 : 0.5} />
    <ellipse cx={x} cy={y + 45} rx={85} ry={12} fill={look.realHot} opacity={0.85} filter={look.glow ? `url(#${id}-g)` : undefined} />
  </g>
);

/** The lamplit room at night: a window of stars, a sofa, the stand-in seated, seen from behind (the home base). */
/** firstPerson: the room as you see it from the sofa (no stand-in, no sofa back). */
export const Room: React.FC<{look: Look; id: string; t: number; firstPerson?: boolean; children?: React.ReactNode}> = ({look, id, t, firstPerson, children}) => {
  const win = {x: 560, y: 150, w: 800, h: 520};
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.wallTop} />
          <stop offset="1" stopColor={look.wallLow} />
        </linearGradient>
        <clipPath id={`${id}-win`}><rect x={win.x} y={win.y} width={win.w} height={win.h} /></clipPath>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill={`url(#${id}-wall)`} />
      <g clipPath={`url(#${id}-win)`}>
        <Sky look={look} id={`${id}-sky`} x0={win.x} x1={win.x + win.w} y0={win.y} y1={win.y + win.h} stars={110} />
        <Hills look={look} id={`${id}-h`} y={win.y + win.h - 60} seed={4} />
      </g>
      {/* frame, mullions, sill */}
      <rect x={win.x} y={win.y} width={win.w} height={win.h} fill="none" stroke={look.flat ? '#2A1F5A' : '#141E38'} strokeWidth={20} />
      <line x1={win.x + win.w / 2} y1={win.y} x2={win.x + win.w / 2} y2={win.y + win.h} stroke={look.flat ? '#2A1F5A' : '#141E38'} strokeWidth={12} />
      <line x1={win.x} y1={win.y + win.h * 0.45} x2={win.x + win.w} y2={win.y + win.h * 0.45} stroke={look.flat ? '#2A1F5A' : '#141E38'} strokeWidth={10} />
      <rect x={win.x - 34} y={win.y + win.h + 8} width={win.w + 68} height={20} rx={5} fill={look.furnitureLit} />
      {/* floor */}
      <rect x={0} y={930} width={W} height={150} fill={look.floor} />
      <Lamp look={look} id={`${id}-lamp`} x={1660} y={430} />
      <Shelf look={look} id={`${id}-shelf`} x={110} y={300} />
      {children}
      {!firstPerson && (
        <>
      {/* the stand-in, then the sofa back in front */}
      <SeatedBack x={1010} y={846} s={1.2} t={t} look={look.person} warm={0.7} id={`${id}-you`} />
      <path d="M560 1080 V915 Q560 876 604 874 H1420 Q1464 876 1464 915 V1080 Z" fill={look.furniture} />
      <path d="M560 915 Q560 876 604 874 H1420 Q1464 876 1464 915" fill="none" stroke={look.flat ? look.lamp : look.seen} strokeWidth={look.flat ? 5 : 2} opacity={look.flat ? 0.6 : 0.5} />
      <path d="M600 912 H1424" stroke={look.flat ? '#3E2A6E' : '#0B1328'} strokeWidth={4} opacity={0.7} />
      {[700, 1012, 1324].map((cx) => <path key={cx} d={`M${cx} 930 Q${cx + 6} 1000 ${cx} 1080`} stroke={look.flat ? '#3E2A6E' : '#0B1328'} strokeWidth={3} fill="none" opacity={0.5} />)}
        </>
      )}
    </g>
  );
};

/** A standing person seen from the side (shared rig), recoloured for the look. */
export const Person: React.FC<{look: Look; id: string; x: number; y: number; s?: number; t: number; flip?: boolean; who?: HumanLook;
  nearArm?: {a: number; e: number}; farArm?: {a: number; e: number}; handProp?: React.ReactNode; lean?: number}> = ({
  look, id, x, y, s = 1, t, flip, who, nearArm, farArm, handProp, lean,
}) => (
  <Human x={x} y={y} s={s} t={t} id={id} flip={flip} look={who ?? look.person} handProp={handProp} shadow
    pose={{mode: 'stand', nearArm, farArm, lean}} />
);

/** A full moon: craters and terminator softness; flat look gets a two-tone disc and a halo. */
export const Moon: React.FC<{look: Look; id: string; cx: number; cy: number; r: number}> = ({look, id, cx, cy, r}) => (
  <g>
    <defs>
      <radialGradient id={`${id}-m`} cx="0.4" cy="0.38" r="0.7">
        <stop offset="0" stopColor={look.flat ? '#FFF8E8' : '#F4F1E6'} />
        <stop offset="1" stopColor={look.flat ? '#F2D9B3' : '#B9B3A2'} />
      </radialGradient>
    </defs>
    {look.flat && <circle cx={cx} cy={cy} r={r * 1.35} fill="#FFFFFF" opacity={0.12} />}
    <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-m)`} />
    {[[-0.3, -0.25, 0.22], [0.25, 0.1, 0.16], [-0.1, 0.35, 0.12], [0.35, -0.35, 0.1], [-0.42, 0.15, 0.09]].map(([dx, dy, rr], i) => (
      <circle key={i} cx={cx + dx * r} cy={cy + dy * r} r={rr * r} fill={look.flat ? '#E6C99C' : '#9E978A'} opacity={0.55} />
    ))}
  </g>
);

/** A bookshelf: three shelves of books in varied sizes and colours, a plant on top. */
export const Shelf: React.FC<{look: Look; id: string; x: number; y: number}> = ({look, id, x, y}) => {
  const cols = look.flat ? ['#FF7A9A', '#FFC46B', '#5FE1E8', '#B48CFF', '#FF9F6B', '#7FD8A0'] : ['#2A3F70', '#1E2F5A', '#3A2E5E', '#24406A', '#2E2448', '#1B3550'];
  return (
    <g>
      <rect x={x} y={y} width={300} height={630} rx={8} fill={look.furniture} />
      {[0, 1, 2].map((k) => {
        const sy = y + 40 + k * 195;
        let bx = x + 22;
        const books = [];
        for (let i = 0; ; i++) {
          const w = 18 + random(`${id}w${k}${i}`) * 22, h = 110 + random(`${id}h${k}${i}`) * 50;
          if (bx + w > x + 280) break;
          books.push(<rect key={i} x={bx} y={sy + 160 - h} width={w} height={h} rx={3} fill={cols[Math.floor(random(`${id}c${k}${i}`) * cols.length)]}
            stroke={look.flat ? 'none' : look.seen} strokeWidth={0.8} strokeOpacity={0.35} />);
          bx += w + 3;
        }
        return (
          <g key={k}>
            <rect x={x + 14} y={sy} width={272} height={170} rx={4} fill={look.wallLow} opacity={0.6} />
            {books}
            <rect x={x + 6} y={sy + 160} width={288} height={14} fill={look.furnitureLit} />
          </g>
        );
      })}
      {/* a plant on top */}
      <path d={`M${x + 150} ${y} q-60 -70 -20 -130 M${x + 150} ${y} q10 -90 50 -120 M${x + 150} ${y} q60 -50 90 -70`} fill="none" stroke={look.flat ? '#4CC26A' : '#1F6B55'} strokeWidth={14} strokeLinecap="round" />
      <path d={`M${x + 112} ${y - 46} H${x + 188} L${x + 178} ${y} H${x + 122} Z`} fill={look.flat ? '#FF8A5B' : '#3A2E5E'} />
    </g>
  );
};
