// Section 1 · The fast part (s05–s10). Look A (neon).
// s05 one bead of light from a phone pixel to an eye in a blink; s06 the cutaway eye: rays bend, cross, and the ball
// lands upside down; s07 the picture breaks into signals pouring into the nerve; s08 a low flight over the retina's
// sensors; s09 a hundred lanes merging into one cable; s10 the head and the route, the counter starting to wobble.
import React from 'react';
import {random} from 'remotion';
import {Ball, GlowF, RouteStrip, ShadowF} from '../art';
import {NEON} from '../look';
import type {Look} from '../look';
import {SeeThroughHead} from '../models';
import {L, LE, W as WD} from '../timing';
import {ease, glide, lerp, pop, prog, vis} from '../../../shared/anim';
import {Backdrop, BigEye, Cam, Counter, Frame, H, Label, W} from './kit';
import type {Shot} from './shots';

const A = NEON;

/** A five-pointed star (the up/down marker on the ball). */
const star = (x: number, y: number, r: number) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${x + rr * Math.cos(a)} ${y + rr * Math.sin(a)} `;
  }
  return d + 'Z';
};

// ---------------------------------------------------------------- s05 · screen to eye

const Phone: React.FC<{look: Look; x: number; y: number}> = ({look, x, y}) => (
  <g transform={`translate(${x} ${y})`}>
    <defs>
      <linearGradient id="ph-scr" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#1B3A7A" />
        <stop offset="1" stopColor="#0B1838" />
      </linearGradient>
    </defs>
    <rect x={-160} y={-300} width={320} height={600} rx={46} fill="#0A0F20" stroke={look.line} strokeWidth={4} />
    <rect x={-142} y={-280} width={284} height={560} rx={32} fill="url(#ph-scr)" />
    {/* a tiny frame of this very video on the screen: the room, the window, the ball */}
    <rect x={-112} y={-170} width={224} height={150} rx={8} fill={look.wallLow} />
    <rect x={-56} y={-150} width={112} height={74} fill={look.skyMid} />
    <circle cx={-20} cy={-120} r={14} fill={look.real} />
    <circle cx={86} cy={-80} r={8} fill={look.lamp} opacity={0.8} />
    {[0, 1, 2].map((i) => <rect key={i} x={-112} y={20 + i * 40} width={224 - i * 50} height={16} rx={8} fill={look.inkFaint} opacity={0.4} />)}
    <rect x={-40} y={-268} width={80} height={14} rx={7} fill="#05070D" />
  </g>
);

const PIX: [number, number] = [340, 420]; // the lit pixel on the phone (the ball on its screen)

const ScreenToEye: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s05');
  const hit = WD('s05', 'reaches');
  const ex = 1360, ey = 540, es = 0.62;
  const pupil: [number, number] = [ex - 0.55 * 150 * es, ey + 20];
  const fly = prog(f, hit, 8, (x) => x);
  const trail = vis(f, hit, 2, hit + 10, 34);
  const mag = pop(f, s + 14, 60, 14);
  const counter = vis(f, WD('s05', 'billionth'), 14);
  const route = vis(f, WD('s05', 'eye'), 16);
  const blinkT = (f - hit - 8) / 60;
  const flinch = blinkT > 0 && blinkT < 0.3 ? Math.sin((blinkT / 0.3) * Math.PI) * 0.12 : 0;
  return (
    <Frame look={look}>
      <defs><GlowF id="se-g" std={9} /></defs>
      <Backdrop look={look} id="se" cx={0.5} />
      <Cam x={960} y={540} z={1 + 0.03 * prog(f, s, 300)}>
        <Phone look={look} x={300} y={560} />
        <circle cx={PIX[0]} cy={PIX[1]} r={22} fill={look.realHot} opacity={0.5} filter="url(#se-g)" />
        {/* magnifier: the lit pixel's red, green and blue sub-pixels */}
        {mag > 0.01 && (
          <g opacity={Math.min(1, mag)}>
            <line x1={PIX[0] + 14} y1={PIX[1] - 14} x2={520} y2={250} stroke={look.inkDim} strokeWidth={2} opacity={0.6} />
            <g transform={`translate(560 210) scale(${mag})`}>
              <circle r={112} fill="#05070D" stroke={look.inkDim} strokeWidth={4} />
              {Array.from({length: 25}, (_, i) => {
                const gx = (i % 5) - 2, gy = Math.floor(i / 5) - 2, lit = gx === 0 && gy === 0;
                return ['#FF3B4E', '#3BFF7A', '#3B8BFF'].map((c, k) => (
                  <rect key={`${i}${k}`} x={gx * 40 - 18 + k * 12} y={gy * 40 - 16} width={9} height={32} rx={3} fill={c} opacity={lit ? 1 : 0.16} />
                ));
              })}
              <circle r={112} fill="none" stroke={look.seenSoft} strokeWidth={2} opacity={0.5} />
            </g>
          </g>
        )}
        {/* a framed close-up of the eye */}
        <defs><clipPath id="se-cu"><circle cx={ex} cy={ey} r={300} /></clipPath></defs>
        <g clipPath="url(#se-cu)">
          <rect x={ex - 310} y={ey - 310} width={620} height={620} fill={look.person.skinShade} />
          <g transform={`translate(${ex} ${ey + 20}) scale(${es})`}>
            <BigEye look={look} id="se-eye" gx={-0.55} gy={0} blink={flinch} />
          </g>
        </g>
        <circle cx={ex} cy={ey} r={300} fill="none" stroke={look.seenSoft} strokeWidth={4} opacity={0.7} />
        {/* the bead of light: one blink-fast streak, then a faint steady stream */}
        {trail > 0 && (
          <g filter="url(#se-g)">
            <line x1={PIX[0]} y1={PIX[1]} x2={lerp(PIX[0], pupil[0], fly)} y2={lerp(PIX[1], pupil[1], fly)} stroke={look.realHot} strokeWidth={6} opacity={trail} strokeLinecap="round" />
            {fly < 1 && <circle cx={lerp(PIX[0], pupil[0], fly)} cy={lerp(PIX[1], pupil[1], fly)} r={10} fill="#FFFFFF" />}
          </g>
        )}
        {f > hit + 20 && Array.from({length: 6}, (_, k) => {
          const u = (((f - hit) / 22 + k / 6) % 1);
          return <circle key={k} cx={lerp(PIX[0], pupil[0], u)} cy={lerp(PIX[1], pupil[1], u)} r={4} fill={look.real} opacity={0.45 * vis(f, hit + 20, 30)} />;
        })}
      </Cam>
      {counter > 0 && <Counter look={look} x={1280} y={80} value="0.000000001" label="SCREEN TO EYE" size={40} op={counter} />}
      {route > 0 && <g opacity={route}><RouteStrip look={look} id="se-route" y={985} p={0} /></g>}
    </Frame>
  );
};

// ---------------------------------------------------------------- s06–s07 · the cutaway eye, then signals

const CX = 1130, CY = 520, R = 330;
const LENS_X = CX - R * 0.62;
const ret = (a: number): [number, number] => [CX + R * 0.9 * Math.cos(a), CY + R * 0.9 * Math.sin(a)];
const TOP = ret(0.343), BOT = ret(-0.343);
const BALL_Y = [420, 620];
const DISC: [number, number] = [CX + R * 0.9, CY];
const NERVE = `M${CX + R * 0.86} ${CY} C${CX + R * 1.2} ${CY + 12} ${CX + R * 1.5} ${CY + 70} 2500 ${CY + 170}`;
const nerveAt = (u: number): [number, number] => {
  const p0 = [CX + R * 0.86, CY], p1 = [CX + R * 1.2, CY + 12], p2 = [CX + R * 1.5, CY + 70], p3 = [2500, CY + 170];
  const b = (k: number) => (1 - u) ** 3 * p0[k] + 3 * (1 - u) ** 2 * u * p1[k] + 3 * (1 - u) * u * u * p2[k] + u ** 3 * p3[k];
  return [b(0), b(1)];
};

const CutawayEye: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s6 = L('s06'), s7 = L('s07');
  const outer = prog(f, WD('s06', 'bends') - 10, 40, ease.inOut);
  const inner = prog(f, WD('s06', 'lands') - 6, 30, ease.inOut);
  const image = pop(f, WD('s06', 'upside'), 60, 13);
  const label = vis(f, WD('s06', 'upside') + 6, 14, WD('s07', 'no'), 16);
  const dissolve = prog(f, WD('s07', 'picture') - 6, 50, ease.inOut);
  const signals = WD('s07', 'signals');
  const pan = prog(f, s7 + 30, 260, ease.inOut);
  const z = lerp(1 + 0.04 * prog(f, s6, 300), 1.22, pan);
  const cx = lerp(980, 1320, pan), cy = lerp(540, 590, pan);
  const ray = (y0: number, ly: number, end: [number, number], k: number, j: number) => {
    const p1x = 290, p2x = LENS_X + 28;
    const a = Math.min(1, outer), b = Math.min(1, inner);
    const mx = lerp(p1x, p2x, a), my = lerp(y0, ly, a);
    return (
      <g key={`${k}${j}`}>
        <line x1={p1x} y1={y0} x2={mx} y2={my} stroke={k === 0 ? look.real : look.realHot} strokeWidth={j === 0 ? 4 : 2} opacity={(j === 0 ? 0.95 : 0.4) * (1 - dissolve * 0.6)} filter={j === 0 ? 'url(#ce-g)' : undefined} />
        {b > 0 && <line x1={p2x} y1={ly} x2={lerp(p2x, end[0], b)} y2={lerp(ly, end[1], b)} stroke={k === 0 ? look.real : look.realHot} strokeWidth={j === 0 ? 4 : 2} opacity={(j === 0 ? 0.95 : 0.45) * (1 - dissolve * 0.6)} filter={j === 0 ? 'url(#ce-g)' : undefined} />}
      </g>
    );
  };
  // the signal stream (s07): pulses spawn from the image on the retina, run to the nerve's exit and pour down it
  const stream: React.ReactNode[] = [];
  if (dissolve > 0) {
    const t0 = WD('s07', 'picture');
    for (let k = Math.max(0, Math.floor((f - t0 - 120) / 2)); k <= Math.floor((f - t0) / 2); k++) {
      const age = f - t0 - k * 2;
      if (age < 0 || age > 120) continue;
      const a = (random(`sa${k}`) - 0.5) * 0.62, r0 = 0.9;
      const sx = CX + R * r0 * Math.cos(0.343 + a * 0.4) - random(`sd${k}`) * 30, sy = CY + 100 * (random(`sy${k}`) - 0.5) * 2 + 0;
      const u1 = Math.min(1, age / 30), u2 = Math.max(0, (age - 30) / 90);
      const [nx, ny] = nerveAt(ease.in(u2) * 0.9);
      const x = u2 > 0 ? nx : lerp(sx, DISC[0], ease.inOut(u1)), y = u2 > 0 ? ny + (random(`so${k}`) - 0.5) * 70 * (1 - u2 * 0.5) : lerp(sy, DISC[1], ease.inOut(u1));
      const on = f > signals - 10 ? (random(`fl${k}-${Math.floor(f / 4)}`) > 0.25 ? 1 : 0.25) : 0.9;
      stream.push(<circle key={k} cx={x} cy={y} r={7} fill={look.seenSoft} opacity={on} filter="url(#ce-g)" />);
    }
  }
  return (
    <Frame look={look}>
      <defs>
        <GlowF id="ce-g" std={9} />
        <ShadowF id="ce-sh" color={look.shadow} dy={14} std={12} op={0.45} />
        <radialGradient id="ce-vit" cx="0.45" cy="0.45" r="0.7">
          <stop offset="0" stopColor="#16264F" stopOpacity={0.9} />
          <stop offset="1" stopColor="#0A1430" stopOpacity={0.95} />
        </radialGradient>
        <radialGradient id="ce-lens" cx="0.4" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="1" stopColor={look.lens} stopOpacity="0.55" />
        </radialGradient>
        <linearGradient id="ce-nerve" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={look.nerve} stopOpacity={0.9} />
          <stop offset="1" stopColor={look.nerve} stopOpacity={0.55} />
        </linearGradient>
        <clipPath id="ce-in"><circle cx={CX} cy={CY} r={R * 0.9} /></clipPath>
      </defs>
      <Backdrop look={look} id="ce" cx={0.6} />
      <Cam x={cx} y={cy} z={z}>
        <Ball look={look} id="ce-ball" x={250} y={520} r={110} kind="real" />
        <path d={star(250, 452, 22)} fill="#FFFFFF" opacity={0.95} />
        {/* the optic nerve leaving the back of the eye, out to the right */}
        <path d={NERVE} fill="none" stroke="url(#ce-nerve)" strokeWidth={118} strokeLinecap="round" opacity={0.85} />
        <path d={NERVE} fill="none" stroke="#8A5A14" strokeWidth={5} opacity={0.6} transform="translate(0 30)" />
        <path d={NERVE} fill="none" stroke="#FFE2A6" strokeWidth={4} opacity={0.35} transform="translate(0 -36)" />
        <circle cx={CX} cy={CY} r={R} fill={look.sclera} />
        <circle cx={CX} cy={CY} r={R} fill="none" stroke={look.scleraShade} strokeWidth={10} opacity={0.6} />
        <circle cx={CX} cy={CY} r={R * 0.93} fill="#7A2D45" opacity={0.9} />
        <circle cx={CX} cy={CY} r={R * 0.9} fill={look.retina} />
        <circle cx={CX} cy={CY} r={R * 0.86} fill="url(#ce-vit)" />
        {/* rays: from the top and bottom of the ball, bending at the front and crossing */}
        {[0, 1].map((k) => [-1, 0, 1].map((j) => ray(BALL_Y[k], CY + j * 70, k === 0 ? TOP : BOT, k, j)))}
        {/* the image on the retina: the ball, upside down */}
        {image > 0.01 && (
          <g transform={`translate(${TOP[0] - 34} ${CY}) rotate(180) scale(${Math.min(1.1, image)})`} opacity={1 - dissolve}>
            <ellipse rx={34} ry={100} fill={look.real} opacity={0.92} filter="url(#ce-g)" />
            <path d="M-24 -56 Q0 -6 24 -56" fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={0.6} />
            <ellipse rx={34} ry={100} fill="none" stroke={look.realHot} strokeWidth={3} />
            <path d={star(0, -66, 12)} fill="#FFFFFF" opacity={0.95} />
          </g>
        )}
        {/* the cornea, iris and lens at the front */}
        <path d={`M${CX - R * 0.78} ${CY - R * 0.62} Q${CX - R * 1.22} ${CY} ${CX - R * 0.78} ${CY + R * 0.62}`} fill={look.lens} opacity={0.3} />
        <path d={`M${CX - R * 0.78} ${CY - R * 0.62} Q${CX - R * 1.22} ${CY} ${CX - R * 0.78} ${CY + R * 0.62}`} fill="none" stroke={look.seenSoft} strokeWidth={3} opacity={0.8} />
        <rect x={LENS_X - 14} y={CY - R * 0.62} width={22} height={R * 0.36} rx={8} fill={look.iris} />
        <rect x={LENS_X - 14} y={CY + R * 0.26} width={22} height={R * 0.36} rx={8} fill={look.iris} />
        <ellipse cx={LENS_X + 28} cy={CY} rx={42} ry={R * 0.3} fill="url(#ce-lens)" stroke={look.seenSoft} strokeWidth={2.5} opacity={0.95} />
        {stream}
        {label > 0 && <Label look={look} x={CX + R * 0.84} y={CY + R + 92} size={26} color={look.inkDim} op={label}>UPSIDE DOWN</Label>}
      </Cam>
    </Frame>
  );
};

// ---------------------------------------------------------------- s08 · low over the retina, a field of sensors

const SensorField: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s08');
  const speed = 0.9; // rows per second
  const scroll = ((f - s) / 60) * speed;
  const HOR = 360, FOC = 520, CAMH = 1;
  const rows: React.ReactNode[] = [];
  for (let k = 40; k >= 0; k--) {
    const kk = k + Math.floor(scroll);
    const z = 1.1 + (k - (scroll % 1)) * 0.62;
    if (z < 0.9) continue;
    const sp = 0.2 * Math.max(1, z / 4);
    const xmax = (1000 * z) / FOC;
    const n = Math.ceil(xmax / sp);
    const fog = Math.max(0, Math.min(1, 1.25 - z / 26));
    const sy0 = HOR + (CAMH * FOC) / z;
    for (let j = -n; j <= n; j++) {
      const seed = `${kk}:${j}`;
      const jit = (random(`jx${seed}`) - 0.5) * sp * 0.5;
      const x = j * sp + jit;
      const sx = 960 + (x * FOC) / z;
      if (sx < -40 || sx > 1960) continue;
      const bowl = ((sx - 960) / 960) ** 2 * 150 * (1 - 1.1 / z);
      const sy = sy0 - bowl;
      const cone = random(`c${seed}`) < 0.08;
      const sz = (FOC / z) * (cone ? 0.11 : 0.07);
      const tw = 0.55 + 0.45 * Math.sin(f / 9 + random(`p${seed}`) * 30);
      const col = cone ? [look.real, '#FF6A8E', look.seen][Math.floor(random(`cc${seed}`) * 3)] : look.seenSoft;
      rows.push(
        <g key={seed} opacity={fog}>
          <ellipse cx={sx} cy={sy - sz * 0.6} rx={sz * 1.4} ry={sz * 1.4} fill={col} opacity={0.12 * tw} />
          <rect x={sx - sz * 0.34} y={sy - sz * (cone ? 1.4 : 2.2)} width={sz * 0.68} height={sz * (cone ? 1.4 : 2.2)} rx={sz * 0.34} fill={col} opacity={0.55 + 0.45 * tw} />
        </g>,
      );
    }
  }
  const lab = vis(f, WD('s08', 'hundred'), 16);
  return (
    <Frame look={look} bg="#03050C">
      <defs>
        <linearGradient id="sf-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#03050C" />
          <stop offset="0.33" stopColor="#0A1430" />
          <stop offset="0.36" stopColor="#3A1A3A" />
          <stop offset="1" stopColor="#12081A" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill="url(#sf-sky)" />
      {/* the far wall of the eye, a soft red glow at the horizon */}
      <ellipse cx={960} cy={HOR} rx={1300} ry={60} fill={look.retina} opacity={0.18} />
      {rows}
      {lab > 0 && <Label look={look} x={960} y={150} size={34} op={lab}>MORE THAN 100 MILLION LIGHT SENSORS</Label>}
    </Frame>
  );
};

// ---------------------------------------------------------------- s09 · a hundred lanes merging into one

const Funnel: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s09');
  const merge = prog(f, WD('s09', 'squeezed') - 6, 70, ease.inOut);
  const lab = pop(f, WD('s09', 'hundred'), 60, 13);
  const N = 100;
  const end: [number, number] = [1180, 560];
  const laneY = (i: number) => 120 + (i / (N - 1)) * 860;
  const lane = (i: number) => {
    const y0 = laneY(i);
    const y1 = lerp(y0, end[1] + (i / (N - 1) - 0.5) * 40, merge);
    return {d: `M-40 ${y0} C500 ${y0} ${lerp(900, 760, merge)} ${y1} ${end[0]} ${y1}`, p: [[-40, y0], [500, y0], [lerp(900, 760, merge), y1], [end[0], y1]] as [number, number][]};
  };
  const at = (p: [number, number][], u: number): [number, number] => {
    const b = (k: number) => (1 - u) ** 3 * p[0][k] + 3 * (1 - u) ** 2 * u * p[1][k] + 3 * (1 - u) * u * u * p[2][k] + u ** 3 * p[3][k];
    return [b(0), b(1)];
  };
  const t = (f - s) / 60;
  return (
    <Frame look={look}>
      <defs><GlowF id="fn-g" std={10} /></defs>
      <Backdrop look={look} id="fn" cx={0.6} />
      <Cam x={960} y={540} z={1 + 0.03 * prog(f, s, 400)}>
        {Array.from({length: N}, (_, i) => {
          const l = lane(i);
          const u = ((t * 0.35 + random(`ln${i}`)) % 1);
          const [px, py] = at(l.p, u);
          return (
            <g key={i}>
              <path d={l.d} fill="none" stroke={look.seen} strokeWidth={2} opacity={0.22} />
              <circle cx={px} cy={py} r={4} fill={look.seenSoft} opacity={0.8} />
            </g>
          );
        })}
        {/* the cable: one bundle, the optic nerve */}
        <path d={`M${end[0] - 20} ${end[1]} L2000 ${end[1]}`} stroke={look.nerve} strokeWidth={lerp(40, 70, merge)} strokeLinecap="round" opacity={0.85} />
        <path d={`M${end[0] - 20} ${end[1]} L2000 ${end[1]}`} stroke={look.seenSoft} strokeWidth={6} opacity={0.6} filter="url(#fn-g)" />
        {Array.from({length: 24}, (_, k) => {
          const u = ((t * 1.4 + k / 24) % 1);
          return <circle key={k} cx={end[0] + u * 820} cy={end[1] + Math.sin(k * 2.1) * 14 * merge} r={6} fill="#FFFFFF" opacity={0.85 * merge} filter="url(#fn-g)" />;
        })}
      </Cam>
      {lab > 0.01 && (
        <g transform={`translate(1500 360) scale(${lab})`}>
          <text x={0} y={0} textAnchor="middle" fill={look.ink} fontFamily={look.counterFont} fontWeight={700} fontSize={84} letterSpacing={6}>100 : 1</text>
        </g>
      )}
    </Frame>
  );
};

// ---------------------------------------------------------------- s10 · the head; from here on, slower and stranger

const RouteHead: React.FC<{f: number}> = ({f}) => {
  const look = A;
  const s = L('s10');
  const wob = prog(f, WD('s10', 'slower'), 30) * 4 + prog(f, WD('s10', 'stranger'), 20) * 10;
  const push = prog(f, WD('s10', 'from'), LE('s10') - WD('s10', 'from'), ease.inOut);
  const head = glide(f, s);
  return (
    <Frame look={look}>
      <Backdrop look={look} id="rh" cx={0.45} />
      <Cam x={lerp(960, 1000, push)} y={lerp(540, 470, push)} z={lerp(1, 1.18, push)}>
        <g transform={`translate(560 40) scale(0.96)`} opacity={head}>
          <SeeThroughHead look={look} id="rh-head" p={0.03} pulses={[0.01 + 0.02 * Math.abs(Math.sin(f / 20))]} />
        </g>
      </Cam>
      <Counter look={look} x={1300} y={130} value="0.000000001" label="SO FAR" size={40} wobble={wob} t={(f - s) / 60} />
      <RouteStrip look={look} id="rh-route" y={985} p={0.04} />
    </Frame>
  );
};

export const FAST_SHOTS = (): Shot[] => [
  {id: 'f05-screen', from: L('s05'), look: A, trans: 'fade', dur: 16, render: (f) => <ScreenToEye f={f} />},
  {id: 'f06-eye', from: L('s06'), look: A, trans: 'fade', dur: 24, render: (f) => <CutawayEye f={f} />},
  {id: 'f08-field', from: L('s08'), look: A, trans: 'fade', dur: 30, render: (f) => <SensorField f={f} />},
  {id: 'f09-funnel', from: L('s09'), look: A, trans: 'fade', dur: 30, render: (f) => <Funnel f={f} />},
  {id: 'f10-route', from: L('s10'), look: A, trans: 'fade', dur: 24, render: (f) => <RouteHead f={f} />},
];
