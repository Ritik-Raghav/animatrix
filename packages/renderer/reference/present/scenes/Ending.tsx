// Section 11 · Ending (s94–s96) and the end screen (s97 + tail). Look A, with the memories in look B.
// s94 the hook's toss replayed: the hand closes on the ball on "caught", and the cyan ghost lands later, on "arrive",
// in an already-closed hand; s95 a sunset, then a smiling face, framed in the room's window, each settling a moment
// late behind its cyan ghost; s96 the room: the lamp flickers once, and its cyan ghost flickers a beat later; s97 the
// end screen: the channel lockup, a subscribe button, two video slots and a subscribe circle left clear for YouTube's
// end-screen elements, and the comment question.
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BrandLockup} from '../../../shared/BrandLockup';
import {C, FONT} from '../../../shared/theme';
import {Ball, GlowF, Hills, Room} from '../art';
import {FLAT, NEON} from '../look';
import type {Look} from '../look';
import {FaceFront} from '../models';
import {L, LE, TOTAL_FRAMES, W as WD, sec} from '../timing';
import {ease, lerp, pop, prog, vis} from '../../../shared/anim';
import {CatchArm, quad, tangent} from './ColdOpen';
import {Cam, Frame, H, W} from './kit';
import type {Shot} from './shots';

const A = NEON, B = FLAT;

// ---------------------------------------------------------------- s94 · you caught it before you saw it arrive

const Replay: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s94');
  const caught = WD('s94', 'caught');
  const arrive = WD('s94', 'arrive');
  const T = 70; // frames of flight
  const u = Math.min(1, Math.max(0, (f - (caught - T)) / T));
  const ug = Math.min(1, Math.max(0, (f - (arrive - T)) / T));
  const close = prog(f, caught - 4, 10, ease.out);
  const ghostGone = prog(f, arrive + 4, 24);
  const [bx, by] = quad(u), [gx, gy] = quad(ug);
  const [tx, ty] = tangent(Math.min(u, 0.999)), [gtx, gty] = tangent(Math.min(ug, 0.999));
  const push = prog(f, s, LE('s94') + 30 - s, ease.inOut);
  const ring = f > arrive ? Math.min(1, (f - arrive) / 30) : 0;
  return (
    <Frame look={look} bg={look.wallTop}>
      <defs><GlowF id="rp-g" std={8} /></defs>
      <Cam x={lerp(960, 1100, push)} y={lerp(540, 600, push)} z={lerp(1, 1.4, push)}>
        <Room look={look} id="rp-room" t={f / 60} />
        {ug > 0 && ghostGone < 1 && <g opacity={1 - ghostGone}><Ball look={look} id="rp-ghost" x={gx} y={gy} r={42} kind="seen" dx={gtx} dy={gty} /></g>}
        {u > 0 && <Ball look={look} id="rp-ball" x={bx} y={by} r={42} kind="real" dx={tx} dy={ty} />}
        <CatchArm look={look} close={close} id="rp-arm" />
        {ring > 0 && ring < 1 && <circle cx={1150} cy={612} r={50 + ring * 60} fill="none" stroke={look.seenSoft} strokeWidth={4} opacity={1 - ring} filter="url(#rp-g)" />}
      </Cam>
    </Frame>
  );
};

// ---------------------------------------------------------------- s95 · memories, each a moment late (look B)

const Memories: React.FC<{f: number}> = ({f}) => {
  const look = B;
  const s = L('s95');
  const faceAt = WD('s95', 'face') - 16;
  const toFace = prog(f, faceAt, 30, ease.inOut);
  const settle = (t0: number) => 1 - prog(f, t0 + 10, 60, ease.out); // the ghost's offset shrinks as it settles in
  const g1 = settle(s), g2 = settle(faceAt);
  const win = {x: 360, y: 120, w: 1200, h: 760};
  const sunset = (id: string) => (
    <g>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2E2483" />
          <stop offset="0.55" stopColor="#F46C8C" />
          <stop offset="1" stopColor="#FFC46B" />
        </linearGradient>
      </defs>
      <rect x={win.x} y={win.y} width={win.w} height={win.h} fill={`url(#${id}-sky)`} />
      <circle cx={960} cy={640} r={150} fill="#FFE6A3" />
      <Hills look={look} id={`${id}-h`} y={720} seed={6} />
    </g>
  );
  const face = (id: string) => (
    <g>
      <rect x={win.x} y={win.y} width={win.w} height={win.h} fill="#FFC46B" />
      <circle cx={960} cy={520} r={420} fill="#FFE6A3" opacity={0.5} />
      <g transform="translate(960 560) scale(1.3)"><FaceFront look={look} id={id} gx={0} gy={0} smile={1} blink={0.15} /></g>
    </g>
  );
  return (
    <Frame look={look} bg={look.wallTop}>
      <defs>
        <clipPath id="mm-win"><rect x={win.x} y={win.y} width={win.w} height={win.h} /></clipPath>
        <filter id="mm-cyan" filterUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          <feColorMatrix type="matrix" values="0 0 0 0 0.37  0 0 0 0 0.88  0 0 0 0 0.91  0.33 0.33 0.33 0 0" />
        </filter>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill={look.wallTop} />
      <Cam x={960} y={500} z={1 + 0.04 * prog(f, s, 600)}>
        <g clipPath="url(#mm-win)">
          <g opacity={1 - toFace}>
            {g1 > 0.01 && <g opacity={0.5 * g1} filter="url(#mm-cyan)" transform={`translate(${-60 * g1} 0)`}>{sunset('mm-s2')}</g>}
            <g transform={`translate(${30 * g1} 0)`}>{sunset('mm-s1')}</g>
          </g>
          {toFace > 0 && (
            <g opacity={toFace}>
              {g2 > 0.01 && <g opacity={0.5 * g2} filter="url(#mm-cyan)" transform={`translate(${-60 * g2} 0)`}>{face('mm-f2')}</g>}
              <g transform={`translate(${30 * g2} 0)`}>{face('mm-f1')}</g>
            </g>
          )}
        </g>
        {/* the window frame of the lamplit room */}
        <rect x={win.x} y={win.y} width={win.w} height={win.h} fill="none" stroke="#2A1F5A" strokeWidth={28} />
        <rect x={win.x - 40} y={win.y + win.h + 10} width={win.w + 80} height={26} rx={6} fill={look.furnitureLit} />
      </Cam>
    </Frame>
  );
};

// ---------------------------------------------------------------- s96 · the lamp flickers, and its ghost a beat later

const LAMP: [number, number] = [1660, 430];

const LampFlicker: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s96');
  const fl = WD('s96', 'past') - 2;
  const flick = (t: number) => (f >= t && f < t + 3) || (f >= t + 6 && f < t + 8);
  const push = prog(f, s, LE('s96') + 40 - s, ease.inOut);
  return (
    <Frame look={look} bg={look.wallTop}>
      <defs><GlowF id="lf-g" std={6} /></defs>
      <Cam x={lerp(960, 1380, push)} y={lerp(540, 520, push)} z={lerp(1, 1.3, push)}>
        <Room look={look} id="lf-room" t={f / 60} />
        {/* the lamp's light dips for a moment (only the lamp and its pool, not the frame) */}
        {flick(fl) && (
          <g>
            <ellipse cx={LAMP[0]} cy={LAMP[1] - 30} rx={100} ry={70} fill={look.wallTop} opacity={0.85} />
            <path d={`M${LAMP[0] - 64} ${LAMP[1] - 70} L${LAMP[0] + 64} ${LAMP[1] - 70} L${LAMP[0] + 84} ${LAMP[1]} L${LAMP[0] - 84} ${LAMP[1]} Z`} fill="#3A2A14" opacity={0.85} />
          </g>
        )}
        {/* its cyan ghost: the same lamp, a little behind, flickering a beat later */}
        <g opacity={vis(f, s + 20, 20)}>
          <path d={`M${LAMP[0] - 64 - 16} ${LAMP[1] - 70} L${LAMP[0] + 64 - 16} ${LAMP[1] - 70} L${LAMP[0] + 84 - 16} ${LAMP[1]} L${LAMP[0] - 84 - 16} ${LAMP[1]} Z`}
            fill="none" stroke={look.seenSoft} strokeWidth={3} opacity={flick(fl + 12) ? 0.15 : 0.7} filter="url(#lf-g)" />
        </g>
      </Cam>
    </Frame>
  );
};

// ---------------------------------------------------------------- s97 + tail · the end screen

const Subscribe: React.FC<{x: number; y: number; at: number; f: number}> = ({x, y, at, f}) => {
  const inP = pop(f, at);
  if (inP <= 0) return null;
  const pressAt = at + sec(1.0);
  const squash = 1 - 0.07 * Math.sin(Math.PI * prog(f, pressAt, 9, ease.inOut));
  const done = prog(f, pressAt + 5, 8);
  const w = 380, h = 84;
  return (
    <g transform={`translate(${x} ${y}) scale(${inP * squash})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={C.amber} opacity={1 - done} />
      <rect x={-w / 2 + 1.5} y={-h / 2 + 1.5} width={w - 3} height={h - 3} rx={h / 2} fill="none" stroke={C.inkDim} strokeWidth={3} opacity={done} />
      <text x={0} y={12} fill={C.bg0} opacity={1 - done} fontFamily={FONT.display} fontWeight={900} fontSize={32} letterSpacing={3} textAnchor="middle">SUBSCRIBE</text>
      <g opacity={done}>
        <path d="M -140 2 l 11 11 l 21 -23" fill="none" stroke={C.inkDim} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        <text x={-92} y={12} fill={C.inkDim} fontFamily={FONT.display} fontWeight={800} fontSize={32} letterSpacing={3} textAnchor="start">SUBSCRIBED</text>
      </g>
    </g>
  );
};

export const OUTRO_START = () => L('s97') - sec(0.9);

const EndScreen: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const a0 = OUTRO_START();
  const fadeOut = 1 - prog(f, TOTAL_FRAMES - sec(0.8), sec(0.8), ease.inOut);
  const cues = {
    start: L('s97') - sec(0.6), the: WD('s97', 'the'), numb: WD('s97', 'numb'), neuron: WD('s97', 'neuron'),
    spark: WD('s97', 'neuron') + sec(0.35), idleFrom: WD('s97', 'neuron') + sec(3.5), idleEvery: sec(4),
  };
  const slots = prog(f, WD('s97', 'subscribe') + sec(1.6), sec(0.8));
  const q = prog(f, WD('s97', 'did') - sec(0.15), sec(0.8));
  const ANS = ['YES', 'NO'];
  return (
    <AbsoluteFill style={{opacity: fadeOut, backgroundColor: C.bg1}}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{position: 'absolute'}}>
        <defs>
          <filter id="es-soft" filterUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><feGaussianBlur stdDeviation={10} /></filter>
        </defs>
        {/* the lamplit room, softly behind */}
        <g opacity={0.28} filter="url(#es-soft)"><Room look={look} id="es-room" t={(f - a0) / 60} /></g>
        <rect x={0} y={0} width={W} height={H} fill={C.bg1} opacity={0.45} />
        <BrandLockup cx={W / 2} cy={150} width={760} cues={cues} />
        <Subscribe x={W / 2} y={312} at={WD('s97', 'subscribe') - sec(0.1)} f={f} />
        {/* left clear for YouTube's end-screen elements: two videos and the subscribe circle */}
        <g opacity={slots * 0.5}>
          {[180, 1110].map((x) => <rect key={x} x={x} y={400} width={630} height={354} rx={22} fill="none" stroke={C.cyan} strokeWidth={3} strokeDasharray="14 12" />)}
          <circle cx={W / 2} cy={577} r={96} fill="none" stroke={C.amber} strokeWidth={3} strokeDasharray="10 10" />
        </g>
        {q > 0 && (
          <text x={W / 2} y={872} fill={C.ink} opacity={q} fontFamily={FONT.display} fontWeight={800} fontSize={46} textAnchor="middle"
            transform={`translate(0 ${(1 - q) * 12})`}>Did you catch the colours changing?</text>
        )}
        {ANS.map((g, i) => {
          const p = pop(f, WD('s97', 'colours') + i * 6, 60, 14);
          if (p <= 0) return null;
          return (
            <g key={g} transform={`translate(${W / 2 + (i ? 110 : -110)} 950) scale(${p})`}>
              <rect x={-90} y={-29} width={180} height={58} rx={29} fill={C.bg1} stroke={i ? C.line : C.cyanDeep} strokeWidth={2} />
              <text x={0} y={8} fill={C.ink} fontFamily={FONT.mono} fontWeight={700} fontSize={23} letterSpacing={2} textAnchor="middle">{g}</text>
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

export const ENDING_SHOTS = (): Shot[] => [
  {id: 'e94-replay', from: L('s94'), look: A, trans: 'fade', dur: 24, render: (f) => <Replay f={f} />},
  {id: 'e95-memories', from: L('s95'), look: B, trans: 'iris', render: (f) => <Memories f={f} />},
  {id: 'e96-lamp', from: L('s96'), look: A, trans: 'iris', render: (f) => <LampFlicker f={f} />},
  {id: 'e97-end', from: OUTRO_START(), look: A, trans: 'fade', dur: 50, render: (f) => <EndScreen f={f} />},
];

