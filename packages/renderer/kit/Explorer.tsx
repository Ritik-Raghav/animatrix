// The explorer, v2: a small astronaut-like character with articulated, animated limbs.
// (x, y) = point between the feet. `t` = seconds, drives idle/flail motion. Local units ≈ px at scale 1 (height ≈ 80).
import React from 'react';
import {C} from './theme';

export type Pose = 'stand' | 'crouch' | 'jump' | 'fall' | 'float' | 'wave';

type Limb = {a1: number; a2: number}; // angles in degrees from straight down (positive = toward +x)
type PoseDef = {lArm: Limb; rArm: Limb; lLeg: Limb; rLeg: Limb; lift: number; lean: number};

const P: Record<Pose, (t: number) => PoseDef> = {
  stand: (t) => ({lArm: {a1: -14 - Math.sin(t * 1.3) * 2, a2: -6}, rArm: {a1: 14 + Math.sin(t * 1.3) * 2, a2: 6},
    lLeg: {a1: -5, a2: 0}, rLeg: {a1: 5, a2: 0}, lift: 0, lean: 0}),
  crouch: () => ({lArm: {a1: -40, a2: -40}, rArm: {a1: 40, a2: 40}, lLeg: {a1: -55, a2: 70}, rLeg: {a1: 55, a2: -70}, lift: -14, lean: 0}),
  jump: () => ({lArm: {a1: -160, a2: -10}, rArm: {a1: 160, a2: 10}, lLeg: {a1: -12, a2: 25}, rLeg: {a1: 12, a2: -25}, lift: 0, lean: 0}),
  fall: (t) => ({
    lArm: {a1: -128 + Math.sin(t * 9) * 16, a2: -30 + Math.sin(t * 11) * 20}, rArm: {a1: 128 + Math.sin(t * 8 + 1) * 16, a2: 30 + Math.sin(t * 10) * 20},
    lLeg: {a1: -26 + Math.sin(t * 7) * 10, a2: 20 + Math.sin(t * 9) * 15}, rLeg: {a1: 26 + Math.sin(t * 7 + 2) * 10, a2: -20 + Math.sin(t * 8) * 15},
    lift: 0, lean: Math.sin(t * 3) * 4}),
  float: (t) => ({lArm: {a1: -100 + Math.sin(t * 1.4) * 10, a2: -12}, rArm: {a1: 100 + Math.sin(t * 1.4 + 1) * 10, a2: 12},
    lLeg: {a1: -32 + Math.sin(t * 1.1) * 6, a2: 10}, rLeg: {a1: 32 + Math.sin(t * 1.1 + 2) * 6, a2: -10}, lift: 0, lean: 0}),
  wave: (t) => ({lArm: {a1: -14, a2: -6}, rArm: {a1: 150, a2: 30 + Math.sin(t * 9) * 28}, lLeg: {a1: -5, a2: 0}, rLeg: {a1: 5, a2: 0}, lift: 0, lean: 0}),
};

const rad = (d: number) => (d * Math.PI) / 180;
const seg = (x: number, y: number, ang: number, len: number): [number, number] => [x + Math.sin(rad(ang)) * len, y + Math.cos(rad(ang)) * len];

/** A limb: two tapered segments with a rounded joint. */
const LimbPath: React.FC<{x: number; y: number; l: Limb; len1: number; len2: number; w: number; fill: string; stroke: string; foot?: boolean}> = ({
  x, y, l, len1, len2, w, fill, stroke, foot,
}) => {
  const [jx, jy] = seg(x, y, l.a1, len1);
  const [ex, ey] = seg(jx, jy, l.a1 + l.a2, len2);
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <line x1={x} y1={y} x2={jx} y2={jy} stroke={stroke} strokeWidth={w + 3} />
      <line x1={jx} y1={jy} x2={ex} y2={ey} stroke={stroke} strokeWidth={w + 2} />
      <line x1={x} y1={y} x2={jx} y2={jy} stroke={fill} strokeWidth={w} />
      <line x1={jx} y1={jy} x2={ex} y2={ey} stroke={fill} strokeWidth={w - 1} />
      {foot ? <ellipse cx={ex} cy={ey} rx={w * 0.75} ry={w * 0.5} fill={C.inkFaint} stroke={stroke} strokeWidth={1.4} />
        : <circle cx={ex} cy={ey} r={w * 0.55} fill={fill} stroke={stroke} strokeWidth={1.4} />}
    </g>
  );
};

export const Explorer: React.FC<{x: number; y: number; scale?: number; rotate?: number; pose?: Pose; t?: number; glow?: boolean; id?: string}> = ({
  x, y, scale = 1, rotate = 0, pose = 'stand', t = 0, glow = true, id = 'ex',
}) => {
  const d = P[pose](t);
  const hipY = -26 + d.lift, shY = -50 + d.lift;
  const suit = '#EEF3FB', shade = '#B9C6DA', line = '#22324F';
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      <defs>
        <linearGradient id={`${id}-visor`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE7A8" /><stop offset="0.5" stopColor={C.amber} /><stop offset="1" stopColor="#B86A12" />
        </linearGradient>
        <linearGradient id={`${id}-suit`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={shade} /><stop offset="0.45" stopColor={suit} /><stop offset="1" stopColor={shade} />
        </linearGradient>
        <radialGradient id={`${id}-halo`}>
          <stop offset="0" stopColor={C.cyan} stopOpacity="0.35" /><stop offset="1" stopColor={C.cyan} stopOpacity="0" />
        </radialGradient>
      </defs>
      {glow && <ellipse cx={0} cy={-40} rx={46} ry={56} fill={`url(#${id}-halo)`} />}
      <g transform={`rotate(${d.lean} 0 ${-40})`}>
        {/* back limbs (slightly darker) */}
        <LimbPath x={-6} y={hipY} l={d.lLeg} len1={13} len2={13} w={8} fill={shade} stroke={line} foot />
        <LimbPath x={-9} y={shY + 3} l={d.lArm} len1={12} len2={11} w={6.5} fill={shade} stroke={line} />
        {/* backpack */}
        <rect x={-13} y={shY - 2} width={26} height={22} rx={6} fill="#5B6B8C" stroke={line} strokeWidth={1.6} transform={`translate(-4 0)`} />
        {/* torso */}
        <path d={`M-10 ${shY} Q-12 ${hipY - 6} -7 ${hipY + 2} H7 Q12 ${hipY - 6} 10 ${shY} Q0 ${shY - 5} -10 ${shY}Z`} fill={`url(#${id}-suit)`} stroke={line} strokeWidth={1.8} />
        <path d={`M-9 ${hipY - 4} H9`} stroke={C.cyan} strokeWidth={2.2} />
        <rect x={-4} y={shY + 6} width={8} height={6} rx={1.5} fill={C.cyanDeep} stroke={C.cyan} strokeWidth={1} />
        {/* helmet */}
        <circle cx={0} cy={shY - 12} r={12.5} fill={`url(#${id}-suit)`} stroke={line} strokeWidth={1.8} />
        <path d={`M-8 ${shY - 15} Q0 ${shY - 22} 9 ${shY - 15} Q10 ${shY - 7} 0 ${shY - 5} Q-9 ${shY - 7} -8 ${shY - 15}Z`} fill={`url(#${id}-visor)`} stroke={line} strokeWidth={1.2} />
        <path d={`M-4 ${shY - 17} Q0 ${shY - 19} 4 ${shY - 17}`} stroke="#fff" strokeWidth={1.6} fill="none" opacity={0.8} strokeLinecap="round" />
        <circle cx={10} cy={shY - 20} r={2} fill={C.cyan} />
        {/* front limbs */}
        <LimbPath x={6} y={hipY} l={d.rLeg} len1={13} len2={13} w={8} fill={suit} stroke={line} foot />
        <LimbPath x={9} y={shY + 3} l={d.rArm} len1={12} len2={11} w={6.5} fill={suit} stroke={line} />
      </g>
    </g>
  );
};
