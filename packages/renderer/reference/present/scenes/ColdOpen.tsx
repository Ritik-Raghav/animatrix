// Section 0 · Cold open (s01–s04) and the title card. Look A (neon), the lamplit room at night.
// s01 a ball is tossed to the stand-in in slow motion, its cyan ghost a beat behind; s02 the shot freezes, a film strip
// slides out of the stand-in's head and the magenta scissors snip a frame; s03 the shot resumes and the hand closes on
// the ball while the ghost is still in the air; s04 a flash of light from the ball into the head, a flash-forward of
// the reveal (the see-through head and the delay), then the title card.
import React from 'react';
import {Ball, GlowF, Room} from '../art';
import {NEON} from '../look';
import type {Look} from '../look';
import {RaisedHand, SeeThroughHead} from '../models';
import {L, STING_F, W as WD} from '../timing';
import {ease, glide, lerp, pop, prog, vis} from '../../../shared/anim';
import {Backdrop, Cam, Counter, FilmStrip, Frame, H, Scissors, W, snip} from './kit';
import type {Shot} from './shots';

const A = NEON;

// ---------------------------------------------------------------- the toss
const P0: [number, number] = [-80, 420], PC: [number, number] = [520, -120], P1: [number, number] = [1150, 612];
export const quad = (u: number): [number, number] => [
  (1 - u) ** 2 * P0[0] + 2 * (1 - u) * u * PC[0] + u * u * P1[0],
  (1 - u) ** 2 * P0[1] + 2 * (1 - u) * u * PC[1] + u * u * P1[1],
];
export const tangent = (u: number): [number, number] => [
  2 * (1 - u) * (PC[0] - P0[0]) + 2 * u * (P1[0] - PC[0]),
  2 * (1 - u) * (PC[1] - P0[1]) + 2 * u * (P1[1] - PC[1]),
];

const T0 = 10; // the ball enters
const FREEZE = () => L('s02'); // the shot freezes as s02 begins
const U_FREEZE = 0.8;
const SPEED = () => U_FREEZE / (FREEZE() - T0); // u per frame (slow motion)
const CATCH = () => WD('s03', 'catch');
const RESUME = () => CATCH() - Math.round((1 - U_FREEZE) / SPEED()); // resumes so the ball lands on "catch"
const GHOST_LAG = 34; // frames of scene time the ghost runs behind

/** Scene clock: stops while the shot is frozen. */
const clock = (f: number) => (f < FREEZE() ? f : f < RESUME() ? FREEZE() : FREEZE() + (f - RESUME()));
const uAt = (tau: number) => Math.max(0, Math.min(1, (tau - T0) * SPEED()));

/** The stand-in's raised right arm and hand, seen from behind. close: 0 open .. 1 closed round the ball. */
const SHOULDER: [number, number] = [1092, 876], ELBOW: [number, number] = [1198, 774], WRIST: [number, number] = [1158, 650];
export const CatchArm: React.FC<{look: Look; close: number; id: string}> = ({look, close, id}) => {
  const P = look.person;
  const seg = `M${SHOULDER[0]} ${SHOULDER[1]} L${ELBOW[0]} ${ELBOW[1]} L${WRIST[0]} ${WRIST[1] + 14}`;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sl`} x1="1060" y1="0" x2="1240" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={P.topShade} />
          <stop offset="0.65" stopColor={P.top} />
          <stop offset="1" stopColor={P.top} />
        </linearGradient>
      </defs>
      <clipPath id={`${id}-sofa`}><rect x={0} y={0} width={W} height={875} /></clipPath>
      {/* the hoodie sleeve: shoulder → elbow → wrist (it rises from behind the sofa back), a crease at the elbow, the lamp's rim */}
      <g clipPath={`url(#${id}-sofa)`}>
      <path d={seg} fill="none" stroke={`url(#${id}-sl)`} strokeWidth={62} strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${ELBOW[0] + 26} ${ELBOW[1] + 4} L${WRIST[0] + 24} ${WRIST[1] + 22}`} stroke={P.rim} strokeWidth={3} opacity={0.55} strokeLinecap="round" />
      <path d={`M${ELBOW[0] - 20} ${ELBOW[1] + 2} q14 -8 26 -2 M${ELBOW[0] - 16} ${ELBOW[1] + 16} q12 -6 22 0`} fill="none" stroke={P.topShade} strokeWidth={4} opacity={0.8} strokeLinecap="round" />
      <path d={`M${(SHOULDER[0] + ELBOW[0]) / 2 - 12} ${(SHOULDER[1] + ELBOW[1]) / 2 + 6} q18 -12 30 -30`} fill="none" stroke={P.topShade} strokeWidth={3.5} opacity={0.6} strokeLinecap="round" />
      </g>
      {/* the hand: back towards us, palm towards the ball */}
      <g transform={`translate(${WRIST[0]} ${WRIST[1]}) rotate(-10) scale(0.64)`}>
        <RaisedHand look={look} id={`${id}-hand`} close={close} />
      </g>
      {/* the cuff */}
      <g transform={`translate(${WRIST[0] + 2} ${WRIST[1] + 22}) rotate(-17)`}>
        <rect x={-32} y={-10} width={64} height={26} rx={11} fill={P.topShade} />
        <path d="M-26 -4 H26" stroke={P.top} strokeWidth={3} opacity={0.6} />
      </g>
    </g>
  );
};

/** One frame of the toss, as a thumbnail in the film strip. */
const TossCell = (i: number, w: number, h: number, look: Look) => {
  const u = 0.12 + i * 0.13;
  const [x, y] = quad(u);
  const sx = w / W, sy = h / H;
  return (
    <g>
      <rect x={w * 0.29} y={h * 0.14} width={w * 0.42} height={h * 0.48} fill={look.skyMid} />
      <rect x={0} y={h * 0.86} width={w} height={h * 0.14} fill={look.floor} />
      <circle cx={w * 0.86} cy={h * 0.46} r={6} fill={look.lamp} opacity={0.8} />
      <circle cx={x * sx} cy={y * sy} r={9} fill={look.real} />
      <ellipse cx={w * 0.53} cy={h * 0.74} rx={14} ry={16} fill={look.person.hair} />
    </g>
  );
};

const RoomShot: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const tau = clock(f);
  const u = uAt(tau), ug = uAt(tau - GHOST_LAG);
  const [bx, by] = quad(u), [gx, gy] = quad(ug);
  const [tx, ty] = tangent(Math.min(u, 0.999)), [gtx, gty] = tangent(Math.min(ug, 0.999));
  const caught = f >= CATCH();
  const close = prog(f, CATCH() - 4, 10, ease.out);
  const ghostGone = prog(f, CATCH() + GHOST_LAG - 4, 14);
  // film strip (s02)
  const s2 = L('s02');
  const strip = glide(f, s2 + 8);
  const stripOut = prog(f, RESUME() - 20, 24, ease.inOut);
  const sn = snip(f, WD('s02', 'edits'));
  const drop = prog(f, WD('s02', 'edits'), 34, ease.in);
  const closeGap = prog(f, WD('s02', 'notice') - 6, 26, ease.inOut);
  // the lag counter (s02 "late" onwards)
  const counter = vis(f, WD('s02', 'late'), 18);
  // s04: a bright bead from the ball into the head, the camera follows
  const s4 = L('s04');
  const bead = prog(f, s4 + 20, 70, ease.inOut);
  const camP = prog(f, s4 + 10, 150, ease.inOut);
  const z = lerp(1 + 0.05 * prog(f, 0, RESUME(), ease.inOut), 2.7, camP);
  const cx = lerp(980, 1040, camP), cy = lerp(548, 720, camP);
  const headX = 1040, headY = 736;
  const bx2 = lerp(P1[0], headX, bead), by2 = lerp(P1[1], headY, bead) - Math.sin(bead * Math.PI) * 60;
  return (
    <Frame look={look} bg={look.wallTop}>
      <defs><GlowF id="co-g" std={10} /></defs>
      <Cam x={cx} y={cy} z={z}>
        <Room look={look} id="co-room" t={f / 60}>
          {/* the toss's path, faint */}
          <path d={`M${P0[0]} ${P0[1]} Q${PC[0]} ${PC[1]} ${P1[0]} ${P1[1]}`} fill="none" stroke={look.real} strokeWidth={3} strokeDasharray="4 14" strokeLinecap="round"
            opacity={0.3 * vis(f, 30, 30) * (1 - prog(f, CATCH(), 30))} />
        </Room>
        {/* the ghost (what you see), a beat behind the real ball */}
        {ug > 0 && ghostGone < 1 && (
          <g opacity={1 - ghostGone}><Ball look={look} id="co-ghost" x={gx} y={gy} r={42} kind="seen" dx={gtx} dy={gty} /></g>
        )}
        {/* the ball flies beyond the stand-in, so the raised hand is always in front of it */}
        {u > 0 && <Ball look={look} id="co-ball" x={caught ? P1[0] : bx} y={caught ? P1[1] : by} r={42} kind="real" dx={tx} dy={ty} />}
        <CatchArm look={look} close={close} id="co-arm" />
        {/* s04: the flash of light from the ball into the head */}
        {bead > 0 && bead < 1 && (
          <g filter="url(#co-g)">
            <path d={`M${P1[0]} ${P1[1]} Q${(P1[0] + headX) / 2} ${(P1[1] + headY) / 2 - 80} ${bx2} ${by2}`} fill="none" stroke={look.realHot} strokeWidth={4} opacity={0.7} />
            <circle cx={bx2} cy={by2} r={9} fill="#FFFFFF" />
          </g>
        )}
      </Cam>
      {/* s02: the film strip slides out of the head; the scissors snip one frame; the strip re-joins */}
      {strip > 0.01 && stripOut < 1 && (
        <g opacity={1 - stripOut}>
          <path d={`M${lerp(1010, 1010, strip)} 720 L960 ${lerp(720, 262, strip)}`} stroke={look.seen} strokeWidth={3} strokeDasharray="3 12" opacity={0.6 * strip} />
          <g transform={`translate(${lerp(1010, 0, strip)} ${lerp(720, 0, strip)}) scale(${lerp(0.05, 1, strip)})`}>
            <FilmStrip look={look} id="co-strip" x={414} y={92} n={6} fw={170} fh={120} cell={(i, w, h) => TossCell(i, w, h, look)}
              cuts={[{i: 3, drop, close: closeGap}]} />
          </g>
          {sn.approach > 0 && sn.leave < 1 && (
            <Scissors look={look} id="co-sc" x={lerp(1540, 1060, sn.approach) + sn.leave * 500} y={lerp(-40, 150, sn.approach) - sn.leave * 260} rot={100} s={0.9} open={sn.open} />
          )}
        </g>
      )}
      {counter > 0 && <Counter look={look} x={1478} y={870} value="0.1" label="WHAT YOU SEE IS LATE BY" size={44} op={counter * (1 - camP)} />}
    </Frame>
  );
};

/** s04 flash-forward: the see-through head, the signal racing to the back, the delay counting up. */
const FlashForward: React.FC<{f: number; from: number}> = ({f, from}) => {
  const look = A;
  const p = prog(f, from + 6, 66, ease.inOut);
  const lag = 0.1 * prog(f, from + 10, 70, ease.out);
  return (
    <Frame look={look}>
      <Backdrop look={look} id="ff" cx={0.45} />
      <Cam x={960} y={540} z={1.04 + 0.04 * prog(f, from, 120)}>
        <g transform="translate(560 40) scale(0.96)">
          <SeeThroughHead look={look} id="ff-head" p={p} pulses={[Math.max(0, p - 0.06), p]} />
        </g>
      </Cam>
      <Counter look={look} x={1400} y={150} value={lag.toFixed(2)} label="WHAT YOU SEE IS LATE BY" size={44} />
    </Frame>
  );
};

/** The title card (about 1 s): the title, with its own late cyan ghost settling into place. */
const TitleCard: React.FC<{f: number; from: number}> = ({f, from}) => {
  const look = A;
  const a = pop(f, from + 2, 60, 16);
  const g = glide(f, from + 8);
  const txt = "YOU'VE NEVER SEEN THE PRESENT";
  const st = {fontFamily: look.display, fontWeight: 900, fontSize: 80, letterSpacing: 3} as const;
  return (
    <Frame look={look}>
      <Backdrop look={look} id="tc" />
      <g transform={`translate(${W / 2} ${H / 2 + 30}) scale(${0.94 + 0.06 * a})`} opacity={Math.min(1, a * 1.4)}>
        <g data-audit="ignore"><text x={lerp(-34, -6, g)} y={0} textAnchor="middle" fill={look.seen} opacity={0.42 * (1 - g * 0.7)} style={st}>{txt}</text></g>
        <text x={0} y={0} textAnchor="middle" fill={look.ink} style={st}>{txt}</text>
      </g>
    </Frame>
  );
};

export const COLD_SHOTS = (): Shot[] => [
  {id: 'c01-room', from: 0, look: A, trans: 'cut', render: (f) => <RoomShot f={f} />},
  {id: 'c04-flash', from: WD('s04', 'find'), look: A, trans: 'iris', dur: 30, at: [54, 66], render: (f) => <FlashForward f={f} from={WD('s04', 'find')} />},
  {id: 'c05-title', from: STING_F.startF, look: A, trans: 'fade', dur: 10, render: (f) => <TitleCard f={f} from={STING_F.startF} />},
];

