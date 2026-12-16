// Section 2 · A thumb-wide window (s11–s20). Look A, with two stories out in the world in look B (the VR study, the
// gorilla), each entered and left through the iris.
// s11 the stand-in on a dusk street holds a thumb out; s12 demo 1 (read the words); s13 first person: everything past
// the thumb blurs, then a magenta brush repaints it; s14–s15 the VR garden, colour only inside the gaze circle;
// s16 demo 2 (the shapes change colour); s17 before and after; s18–s19 the passing game and the gorilla; s20 a restless eye.
import React from 'react';
import {random} from 'remotion';
import {Human} from '../../../shared/Human';
import {GlowF, Person, ShadowF} from '../art';
import {DemoSwap, DemoWords} from '../demos';
import {FLAT, NEON} from '../look';
import type {Look} from '../look';
import {Gorilla, Street, ThumbsUp} from '../models';
import {Garden} from '../StyleFrames';
import {L, W as WD} from '../timing';
import {ease, keys, lerp, pop, prog, vis} from '../../../shared/anim';
import {Backdrop, BigEye, Brush, Cam, Counter, Frame, H, Label, W} from './kit';
import type {Shot} from './shots';

const A = NEON, B = FLAT;

/** A pedestrian crossing the street at a steady walk. */
const Walker: React.FC<{look: Look; id: string; f: number; x0: number; x1: number; y: number; s: number; secs: number; delay?: number; who?: Look['person']}> = ({
  look, id, f, x0, x1, y, s, secs, delay = 0, who,
}) => {
  const u = (((f / 60 - delay) / secs) % 1 + 1) % 1;
  return <Human x={lerp(x0, x1, u)} y={y} s={s} t={f / 60} id={id} flip={x1 < x0} look={who ?? look.person} shadow pose={{mode: 'walk', amount: 1}} />;
};

const STREET_WHO = (look: Look, k: number): Look['person'] => ({
  ...look.person,
  top: ['#6A4FA8', '#2F7F98', '#A8506A'][k % 3], topShade: ['#4A3580', '#1F5F78', '#7A3450'][k % 3], collar: ['#6A4FA8', '#2F7F98', '#A8506A'][k % 3],
  hair: ['#2A1A14', '#1A1A2A', '#5A3A20'][k % 3],
});

// ---------------------------------------------------------------- s11 · thumb out on the street

const StreetThumb: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s11');
  const arm = prog(f, WD('s11', 'thumb') - 6, 40, ease.inOut);
  return (
    <Frame look={look}>
      <Cam x={lerp(960, 900, prog(f, s, 260))} y={560} z={1 + 0.06 * prog(f, s, 260, ease.inOut)}>
        <Street look={look} id="w11-st" />
        <Walker look={look} id="w11-a" f={f} x0={1500} x1={-200} y={835} s={1.05} secs={14} who={STREET_WHO(look, 0)} />
        <Walker look={look} id="w11-b" f={f} x0={200} x1={2100} y={850} s={1.12} secs={16} delay={3} who={STREET_WHO(look, 1)} />
        <Person look={look} id="w11-you" x={820} y={960} s={2.1} t={f / 60} nearArm={{a: lerp(4, 90, arm), e: lerp(12, 0, arm)}}
          handProp={arm > 0.6 ? (
            <g opacity={Math.min(1, (arm - 0.6) * 4)}>
              <rect x={-3} y={-13} width={6} height={12} rx={3} fill={look.person.skin} />
              <rect x={-1.8} y={-12.2} width={3.6} height={3.4} rx={1.4} fill="#F7D3C0" />
            </g>
          ) : undefined} />
      </Cam>
    </Frame>
  );
};

// ---------------------------------------------------------------- s13 · first person: blur past the thumb, then the brush

const StreetBlur: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s13');
  const blur = prog(f, WD('s13', 'blur') - 10, 30, ease.inOut);
  const sweep = prog(f, WD('s13', 'fills') - 4, 100, ease.inOut);
  const bx = lerp(-160, 2080, sweep), by = 420 + Math.sin(sweep * Math.PI * 3) * 40;
  const tip: [number, number] = [944, 470];
  const scene = (id: string) => (
    <g>
      <Street look={look} id={`${id}-st`} />
      <Walker look={look} id={`${id}-a`} f={f} x0={1700} x1={-200} y={835} s={1.05} secs={14} who={STREET_WHO(look, 0)} />
      <Walker look={look} id={`${id}-b`} f={f} x0={100} x1={2100} y={850} s={1.12} secs={16} delay={6} who={STREET_WHO(look, 2)} />
    </g>
  );
  return (
    <Frame look={look}>
      <defs>
        <filter id="w13-blur" filterUnits="userSpaceOnUse" x={-100} y={-100} width={2120} height={1280}>
          <feGaussianBlur stdDeviation={14 * blur} />
        </filter>
        <radialGradient id="w13-m" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.7" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#000000" />
        </radialGradient>
        <mask id="w13-mask" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          <circle cx={tip[0]} cy={tip[1]} r={170} fill="url(#w13-m)" />
          {/* the brush repaints everything behind it */}
          <rect x={-200} y={0} width={bx + 200} height={H} fill="#FFFFFF" />
        </mask>
        <GlowF id="w13-g" std={8} />
      </defs>
      <Cam x={960} y={540} z={1.04}>
        <g filter="url(#w13-blur)">{scene('w13a')}</g>
        <g mask="url(#w13-mask)">{scene('w13a')}</g>
        {blur > 0 && sweep < 1 && <circle cx={tip[0]} cy={tip[1]} r={170} fill="none" stroke={look.seenSoft} strokeWidth={3} strokeDasharray="6 10" opacity={0.6 * blur * (1 - sweep)} />}
        {/* the paint trail and the brush */}
        {sweep > 0 && sweep < 1 && (
          <g>
            <rect x={bx - 260} y={0} width={260} height={H} fill={look.edit} opacity={0.07} />
            <Brush look={look} x={bx} y={by} s={1.4} rot={20} />
          </g>
        )}
      </Cam>
      {/* your own thumb, held out at arm's length; its nail sits in the sharp circle */}
      <g transform={`translate(${tip[0]} ${tip[1] - 18}) scale(0.72)`}><ThumbsUp look={look} id="w13-thumb" /></g>
    </Frame>
  );
};

// ---------------------------------------------------------------- s14–s15 · the VR garden: colour only where they look

const GAZE = (f: number): [number, number] => {
  const s = L('s14');
  const k = (sec: number) => s + Math.round(sec * 60);
  return [
    keys(f, [[k(0), 1100], [k(2.4), 760], [k(4.6), 1280], [k(6.8), 960], [k(9.2), 1160]]),
    keys(f, [[k(0), 470], [k(2.4), 560], [k(4.6), 420], [k(6.8), 610], [k(9.2), 500]]),
  ];
};

const VRGarden: React.FC<{f: number}> = ({f}) => {
  const look = B;
  const s = L('s14');
  const [gx, gy] = GAZE(f);
  const lab = vis(f, WD('s14', 'circle'), 14, L('s15') - 10, 16);
  const nod = Math.max(0, Math.sin(((f - L('s15')) / 60) * Math.PI * 3)) * (f > L('s15') && f < L('s15') + 70 ? 1 : 0);
  const turn = (gx - 960) / 960;
  return (
    <Frame look={look} bg="#000">
      <defs>
        <filter id="w14-grey" filterUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><feColorMatrix type="saturate" values="0" /></filter>
        <radialGradient id="w14-m" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.82" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#000000" />
        </radialGradient>
        <mask id="w14-mask" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><circle cx={gx} cy={gy} r={250} fill="url(#w14-m)" /></mask>
      </defs>
      <Cam x={960} y={540} z={1 + 0.04 * prog(f, s, 600)}>
        <g filter="url(#w14-grey)"><Garden look={look} id="w14-a" /></g>
        <g mask="url(#w14-mask)"><Garden look={look} id="w14-a" /></g>
        <circle cx={gx} cy={gy} r={250} fill="none" stroke={look.seenSoft} strokeWidth={3} strokeDasharray="6 10" opacity={0.7} />
      </Cam>
      {/* the person in the headset, from behind; the head turns with the gaze and nods at "never noticed" */}
      <g transform="translate(860 1110) scale(1.9)">
        <path d="M-120 60 Q-122 -20 -92 -48 Q-58 -68 -22 -72 L22 -72 Q58 -68 92 -48 Q122 -20 120 60 Z" fill={look.person.top} />
        <path d="M-92 -48 Q-58 -68 -22 -72" fill="none" stroke={look.person.rim} strokeWidth={2.5} opacity={0.7} />
        <rect x={-16} y={-100} width={32} height={32} rx={8} fill={look.person.skinShade} />
        <g transform={`translate(${turn * 10} ${nod * 6}) rotate(${turn * 7} 0 -100)`}>
          <ellipse cx={0} cy={-142} rx={46} ry={52} fill={look.person.hair} />
          <rect x={-58} y={-160} width={116} height={34} rx={14} fill="#2B2B44" />
          <rect x={-58} y={-160} width={116} height={34} rx={14} fill="none" stroke="#FFFFFF" strokeWidth={2} opacity={0.5} />
          <path d="M-44 -142 Q0 -128 44 -142" fill="none" stroke="#3B3B5C" strokeWidth={16} strokeLinecap="round" />
          <path d="M0 -194 V-150" stroke="#3B3B5C" strokeWidth={12} strokeLinecap="round" />
          <rect x={-22} y={-150} width={44} height={22} rx={8} fill="#4A4A6E" />
        </g>
      </g>
      {lab > 0 && <Label look={look} x={1100} y={150} size={28} op={lab}>ONLY THIS CIRCLE IS IN COLOUR</Label>}
    </Frame>
  );
};

// ---------------------------------------------------------------- s16–s17 · demo 2 and the before/after card

const FROM = ['#FF4F7B', '#FFB547', '#4FD1FF', '#B46BFF', '#5BE7A9', '#FF7AC8'];
const TO = ['#4FD1FF', '#B46BFF', '#FF4F7B', '#5BE7A9', '#FF7AC8', '#FFB547'];

const BeforeAfter: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s17');
  const pos = [[260, 200], [1660, 200], [200, 620], [1720, 620], [560, 860], [1360, 860]];
  const panel = (x0: number, cols: string[], k: number, name: string) => {
    const a = pop(f, s + 6 + k * 12, 60, 14);
    return (
      <g transform={`translate(${x0} 300) scale(${0.4 * Math.min(1.04, a)})`} opacity={Math.min(1, a * 1.5)}>
        <rect x={0} y={0} width={W} height={H} rx={60} fill="#0B1230" stroke={look.inkFaint} strokeWidth={6} />
        <circle cx={W / 2} cy={H / 2 - 30} r={14} fill="#FFFFFF" />
        {pos.map(([x, y], i) => (i % 2 ? <rect key={i} x={x - 70} y={y - 70} width={140} height={140} rx={24} fill={cols[i]} /> : <circle key={i} cx={x} cy={y} r={75} fill={cols[i]} />))}
        <text x={W / 2} y={H + 130} textAnchor="middle" fill={look.ink} fontFamily={look.display} fontWeight={800} fontSize={90} letterSpacing={10}>{name}</text>
      </g>
    );
  };
  return (
    <Frame look={look} bg="#0B1230" vignette={false}>
      <rect x={0} y={0} width={W} height={H} fill="#0B1230" />
      {panel(120, FROM, 0, 'START')}
      {panel(1032, TO, 1, 'END')}
      <path d="M916 516 L1004 516" stroke={look.inkDim} strokeWidth={6} strokeLinecap="round" opacity={vis(f, s + 30, 14)} />
      <path d="M986 498 L1006 516 L986 534" fill="none" stroke={look.inkDim} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={vis(f, s + 30, 14)} />
    </Frame>
  );
};

// ---------------------------------------------------------------- s18–s19 · the passing game and the gorilla

const GYM_FLOOR = 930;
type Player = {team: 0 | 1; cx: number; ax: number; w: number; ph: number; y: number};
const PLAYERS: Player[] = [
  {team: 0, cx: 380, ax: 90, w: 0.55, ph: 0, y: 885}, {team: 1, cx: 640, ax: 110, w: 0.48, ph: 1.4, y: 975},
  {team: 0, cx: 960, ax: 100, w: 0.6, ph: 2.6, y: 880}, {team: 1, cx: 1250, ax: 110, w: 0.52, ph: 0.8, y: 970},
  {team: 0, cx: 1540, ax: 90, w: 0.5, ph: 3.6, y: 890}, {team: 1, cx: 1760, ax: 70, w: 0.58, ph: 2.1, y: 980},
];
const pX = (p: Player, t: number) => p.cx + p.ax * Math.sin(p.w * t + p.ph);
const PASS = 1.15; // s per pass

const Gym: React.FC<{f: number; replay: boolean}> = ({f, replay}) => {
  const look = B;
  const s18 = L('s18'), s19 = L('s19');
  const t = replay ? ((f - s19) / 60) * 0.55 : (f - s18) / 60;
  const who = (team: 0 | 1, k: number): Look['person'] => ({
    ...look.person, top: team ? '#1B1B26' : '#FFFFFF', topShade: team ? '#0E0E16' : '#D8D8E4', collar: team ? '#1B1B26' : '#FFFFFF',
    bottom: '#2A2A3A', bottomShade: '#1A1A26', hair: ['#2A1A3A', '#4A2A1A', '#1A1A1A'][k % 3], skin: ['#E9A27C', '#C68A64', '#8A5A3C'][k % 3], skinShade: ['#C47A5A', '#A06A48', '#6A4028'][k % 3],
  });
  const team = (k: 0 | 1) => PLAYERS.map((p, i) => ({p, i})).filter((x) => x.p.team === k);
  const ball = (k: 0 | 1, offset: number) => {
    const tm = team(k);
    const n = Math.floor((t + offset) / PASS), u = ((t + offset) / PASS) % 1;
    const a = tm[((n % 3) + 3) % 3], b = tm[(((n + 1) % 3) + 3) % 3];
    const ax = pX(a.p, t), bx = pX(b.p, t);
    const ay = a.p.y - 175, by = b.p.y - 175;
    const yb = lerp(ay, by, u) - Math.sin(u * Math.PI) * 70; // a chest pass
    return {x: lerp(ax, bx, u), y: yb, n};
  };
  const wb = ball(0, 0), bb = ball(1, 0.5);
  const passes = Math.max(0, wb.n);
  // the gorilla (replay only)
  const g0 = WD('s19', 'person') - 30, gStop = WD('s19', 'stroll') + 10, gBeat = gStop + 20, gGo = gBeat + 80, gOut = L('s20') + 30;
  const gx = f < gStop ? lerp(2100, 980, ease.inOut(prog(f, g0, gStop - g0, (x) => x))) : f < gGo ? 980 : lerp(980, -220, prog(f, gGo, gOut - gGo, ease.in));
  const walking = (f > g0 && f < gStop) || f > gGo;
  const step = walking ? Math.abs(Math.sin(f / 9)) : 0;
  const beat = f > gBeat && f < gGo ? 0.55 + 0.45 * Math.abs(Math.sin((f - gBeat) / 5)) : 0;
  const hl = vis(f, gStop - 20, 16, gOut - 30, 20);
  const people = PLAYERS.map((p, i) => {
    const x = pX(p, t), vx = p.ax * p.w * Math.cos(p.w * t + p.ph);
    return {y: p.y, node: <Human key={i} x={x} y={p.y} s={p.team ? 2.2 : 1.95} t={t * 1.2 + i} id={`gp${i}`} flip={vx < 0} look={who(p.team, i)} shadow pose={{mode: 'walk', amount: Math.min(1, Math.abs(vx) / 50), nearArm: {a: 24, e: 50}, farArm: {a: 16, e: 40}}} />};
  });
  if (replay) people.push({y: 935, node: (
    <g key="gor" transform={`translate(${gx} ${935 - step * 10}) rotate(${walking ? Math.sin(f / 9) * 3 : 0}) scale(0.8)`}>
      <Gorilla look={look} id="gym-gor" beat={beat} />
    </g>
  )});
  people.sort((a, b) => a.y - b.y);
  return (
    <Frame look={look} bg="#F2C27E">
      <defs><ShadowF id="gym-sh" color={look.shadow} dy={6} std={5} op={0.3} /></defs>
      <Cam x={960} y={560} z={1 + 0.03 * prog(f, s18, 900)}>
        {/* the gym: a warm wall with panels and windows, a wooden floor */}
        <rect x={-100} y={-100} width={2120} height={GYM_FLOOR + 100} fill="#F2C27E" />
        <rect x={-100} y={560} width={2120} height={GYM_FLOOR - 560} fill="#E9AE66" />
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={60 + i * 380} y={140} width={300} height={260} rx={14} fill="#FFE2AE" stroke="#E39E58" strokeWidth={8} />)}
        {[0, 1, 2, 3, 4].map((i) => <line key={`w${i}`} x1={210 + i * 380} y1={140} x2={210 + i * 380} y2={400} stroke="#E39E58" strokeWidth={6} />)}
        <rect x={-100} y={GYM_FLOOR} width={2120} height={300} fill="#D98C4A" />
        {Array.from({length: 12}, (_, i) => <line key={`f${i}`} x1={-100 + i * 190} y1={GYM_FLOOR} x2={-260 + i * 210} y2={1180} stroke="#C27838" strokeWidth={4} />)}
        <rect x={-100} y={GYM_FLOOR} width={2120} height={8} fill="#FFFFFF" opacity={0.35} />
        {hl > 0 && <ellipse cx={gx} cy={935 - 190} rx={190} ry={250} fill="none" stroke={look.real} strokeWidth={8} opacity={hl} />}
        {people.map((p) => p.node)}
        {/* the two balls: the white team's (counted) and the black team's */}
        {[wb, bb].map((b, k) => (
          <g key={k} filter="url(#gym-sh)">
            <circle cx={b.x} cy={b.y} r={28} fill="#F08A3C" />
            <path d={`M${b.x - 28} ${b.y} H${b.x + 28} M${b.x} ${b.y - 28} V${b.y + 28} M${b.x - 18} ${b.y - 21} Q${b.x - 6} ${b.y} ${b.x - 18} ${b.y + 21} M${b.x + 18} ${b.y - 21} Q${b.x + 6} ${b.y} ${b.x + 18} ${b.y + 21}`} fill="none" stroke="#8A3A10" strokeWidth={2.5} />
          </g>
        ))}
      </Cam>
      {!replay && <Counter look={look} x={1430} y={60} value={String(passes)} unit="" label="WHITE PASSES" size={44} />}
      {replay && <Label look={look} x={150} y={110} size={30} anchor="start" op={vis(f, s19, 12)}>REPLAY · SLOWER</Label>}
    </Frame>
  );
};

// ---------------------------------------------------------------- s20 · an eye that never keeps still

const RestlessEye: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s20');
  const fast = WD('s20', 'never');
  const step = f < fast ? 40 : 18;
  const base = f < fast ? s : fast;
  const k = Math.floor((f - base) / step);
  const target = (n: number): [number, number] => [(random(`rx${n}${base}`) - 0.5) * 1.6, (random(`ry${n}${base}`) - 0.5) * 1.3];
  const [x0, y0] = target(k - 1), [x1, y1] = target(k);
  const u = Math.min(1, ((f - base) % step) / 3);
  const tremor = Math.sin(f * 1.7) * 0.012;
  const gx = lerp(x0, x1, ease.out(u)) + tremor, gy = lerp(y0, y1, ease.out(u));
  return (
    <Frame look={look}>
      <defs><clipPath id="w20-cu"><circle cx={960} cy={530} r={450} /></clipPath></defs>
      <Backdrop look={look} id="w20" />
      <g clipPath="url(#w20-cu)">
        <rect x={500} y={70} width={920} height={920} fill={look.person.skinShade} />
        <g transform={`translate(960 560) scale(0.92)`}><BigEye look={look} id="w20-eye" gx={gx} gy={gy} /></g>
      </g>
      <circle cx={960} cy={530} r={450} fill="none" stroke={look.seenSoft} strokeWidth={4} opacity={0.7} />
    </Frame>
  );
};

// ---------------------------------------------------------------- shots

export const WINDOW_SHOTS = (): Shot[] => [
  {id: 'w11-street', from: L('s11'), look: A, trans: 'fade', dur: 24, render: (f) => <StreetThumb f={f} />},
  {id: 'w12-demo', from: L('s12') + 40, look: A, trans: 'fade', dur: 18, render: (f) => <DemoWords look={A} t={(f - L('s12')) / 60} />},
  {id: 'w13-blur', from: L('s13'), look: A, trans: 'fade', dur: 18, render: (f) => <StreetBlur f={f} />},
  {id: 'w14-vr', from: L('s14'), look: B, trans: 'iris', render: (f) => <VRGarden f={f} />},
  {id: 'w16-demo', from: L('s16'), look: A, trans: 'iris', render: (f) => <DemoSwap look={A} t={(f - L('s16') - 30) / 60} dur={(L('s17') - L('s16') - 60) / 60} />},
  {id: 'w17-card', from: L('s17'), look: A, trans: 'fade', dur: 14, render: (f) => <BeforeAfter f={f} />},
  {id: 'w18-gym', from: L('s18'), look: B, trans: 'iris', render: (f) => <Gym f={f} replay={false} />},
  {id: 'w19-replay', from: L('s19'), look: B, trans: 'fade', dur: 16, render: (f) => <Gym f={f} replay />},
  {id: 'w20-eye', from: L('s20'), look: A, trans: 'iris', render: (f) => <RestlessEye f={f} />},
];

