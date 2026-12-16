// The shot list player: every shot starts at a narration cue (timing.ts) and lasts until the next shot starts.
// Transitions: 'cut', 'fade' (a cross-dissolve) or 'iris' (the circular iris used when the look changes, DESIGN.md).
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {ease, prog} from '../../../shared/anim';
import type {Look} from '../look';

export type Shot = {
  id: string;
  from: number; // absolute frame
  look: Look;
  trans?: 'cut' | 'fade' | 'iris';
  dur?: number; // transition length in frames
  at?: [number, number]; // iris centre, % of the frame
  render: (f: number) => React.ReactNode;
};

export const shotAt = (shots: Shot[], f: number) => {
  let k = -1;
  for (let i = 0; i < shots.length; i++) if (shots[i].from <= f) k = i;
  return k;
};

export const ShotPlayer: React.FC<{shots: Shot[]; fallback?: React.ReactNode}> = ({shots, fallback}) => {
  const f = useCurrentFrame();
  const k = shotAt(shots, f);
  if (k < 0) return <>{fallback}</>;
  const s = shots[k];
  const prev = k > 0 ? shots[k - 1] : null;
  const trans = s.trans ?? 'fade';
  const dur = s.dur ?? (trans === 'iris' ? 42 : 20);
  const p = trans === 'cut' || !prev ? 1 : prog(f, s.from, dur, trans === 'iris' ? ease.inOut : ease.inOut);
  const [ix, iy] = s.at ?? [50, 50];
  return (
    <AbsoluteFill>
      {p < 1 && prev && <AbsoluteFill>{prev.render(f)}</AbsoluteFill>}
      <AbsoluteFill style={p < 1 ? (trans === 'iris' ? {clipPath: `circle(${p * 120}% at ${ix}% ${iy}%)`} : {opacity: p}) : undefined}>
        {s.render(f)}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
