// Small animation vocabulary shared by every scene. All functions take absolute frames.
import {Easing, interpolate, spring} from 'remotion';

export const ease = {
  out: Easing.bezier(0.16, 1, 0.3, 1), // fast start, soft landing (UI-style)
  inOut: Easing.bezier(0.65, 0, 0.35, 1), // camera moves
  in: Easing.bezier(0.7, 0, 0.84, 0),
  snap: Easing.bezier(0.2, 1.4, 0.4, 1), // slight overshoot
};

/** 0→1 between frames [a, a+dur], clamped, eased. */
export const prog = (f: number, a: number, dur: number, e = ease.out) =>
  dur <= 0 ? (f >= a ? 1 : 0) : interpolate(f, [a, a + dur], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e});

/** Fade in at a over `inDur`, optionally fade out at b over `outDur`. */
export const vis = (f: number, a: number, inDur = 12, b?: number, outDur = 12) =>
  prog(f, a, inDur) * (b === undefined ? 1 : 1 - prog(f, b, outDur, ease.inOut));

/** Physically-based pop (0→1 with gentle overshoot). */
export const pop = (f: number, a: number, fps = 60, damping = 12) =>
  f < a ? 0 : spring({frame: f - a, fps, config: {damping, stiffness: 180, mass: 0.6}});

/** Smooth 0→1 spring without overshoot. */
export const glide = (f: number, a: number, fps = 60) => (f < a ? 0 : spring({frame: f - a, fps, config: {damping: 200}}));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Piecewise keyframes: [[frame, value], ...] with eased segments. */
export const keys = (f: number, ks: [number, number][], e = ease.inOut) => {
  if (f <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [f0, v0] = ks[i];
    const [f1, v1] = ks[i + 1];
    if (f <= f1) return lerp(v0, v1, e((f - f0) / Math.max(1, f1 - f0)));
  }
  return ks[ks.length - 1][1];
};

/** Typewriter: number of characters visible. */
export const typed = (text: string, f: number, a: number, cps = 40, fps = 60) =>
  text.slice(0, Math.max(0, Math.min(text.length, Math.floor(((f - a) / fps) * cps))));

/** Count a number up from 0 to `to` between frames. */
export const count = (f: number, a: number, dur: number, to: number) => to * prog(f, a, dur, ease.out);
