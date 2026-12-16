// Free fall through a straight tunnel along Earth's diameter, using a PREM-like gravity profile.
// Calibrated so the time to the centre matches Klotz (2015): 38 min 11 s for the full trip.
import {EARTH} from './theme';

// g (m/s²) at radius r (km), shaped after the Preliminary Reference Earth Model:
// nearly flat through the mantle, peaking at the core–mantle boundary (~1.09 g), then ~linear to 0.
const TABLE: [number, number][] = [
  [6371, 9.82], [6000, 9.9], [5701, 9.97], [5000, 9.94], [4500, 10.05], [4000, 10.28],
  [3480, 10.68], [3000, 9.35], [2500, 7.96], [2000, 6.57], [1221, 4.4], [0, 0],
];

const gRaw = (r: number) => {
  for (let i = 0; i < TABLE.length - 1; i++) {
    const [r0, g0] = TABLE[i];
    const [r1, g1] = TABLE[i + 1];
    if (r <= r0 && r >= r1) return g0 + ((r - r0) / (r1 - r0)) * (g1 - g0);
  }
  return 0;
};

const TARGET_HALF = (38 * 60 + 11) / 2; // s, surface → centre
const DT = 0.05;

const simulate = (k: number) => {
  const ts: number[] = [];
  const rs: number[] = [];
  const vs: number[] = [];
  let r = EARTH.R * 1000;
  let v = 0;
  let t = 0;
  while (r > 0) {
    ts.push(t);
    rs.push(r);
    vs.push(v);
    const a = k * gRaw(r / 1000);
    v += a * DT;
    r -= v * DT;
    t += DT;
  }
  return {ts, rs, vs, tHalf: t};
};

// Calibrate the gravity scale so the half-trip time matches the published value.
let k = 1;
for (let i = 0; i < 6; i++) k *= (simulate(k).tHalf / TARGET_HALF) ** 2;
const SIM = simulate(k);

export const FALL_TIME = TARGET_HALF * 2; // 2291 s

export type FallState = {
  t: number; // s since jumping
  depth: number; // km below the starting surface (0 → 12,742)
  speedKmh: number;
  g: number; // in units of surface g
  r: number; // km from the centre
};

/** State of the faller t seconds after jumping (symmetric about the centre). */
export const fallState = (t: number): FallState => {
  const tc = Math.max(0, Math.min(FALL_TIME, t));
  const firstHalf = tc <= TARGET_HALF;
  const tt = firstHalf ? tc : FALL_TIME - tc;
  const i = Math.min(SIM.ts.length - 1, Math.floor(tt / DT));
  const rKm = SIM.rs[i] / 1000;
  const v = SIM.vs[i];
  return {
    t: tc,
    r: rKm,
    depth: firstHalf ? EARTH.R - rKm : EARTH.R + rKm,
    speedKmh: v * 3.6,
    g: (k * gRaw(rKm)) / 9.82,
  };
};

/** Time (s) at which the faller reaches a given depth on the way down. */
export const timeAtDepth = (depthKm: number) => {
  const target = (EARTH.R - depthKm) * 1000;
  const i = SIM.rs.findIndex((r) => r <= target);
  return i < 0 ? TARGET_HALF : SIM.ts[i];
};

export const gProfile = (r: number) => (k * gRaw(r)) / 9.82;

export const fmtClock = (s: number) => {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
