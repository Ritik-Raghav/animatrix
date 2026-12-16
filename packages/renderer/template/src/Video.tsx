// The film: every shot in order. Scenes live in ./scenes/*.tsx and export their shots (see reference/present).
import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {Shot} from '@kit/shots';
import {NEON} from '@kit/look';

/** Every shot in order of `from`. Parts not animated yet show the placeholder, so the whole timeline stays playable. */
export const SHOTS: Shot[] = [];

export const Pending: React.FC = () => (
  <AbsoluteFill style={{background: NEON.skyTop, alignItems: 'center', justifyContent: 'center'}}>
    <div style={{color: NEON.inkFaint, fontFamily: NEON.counterFont, fontSize: 80, letterSpacing: 12}}>ANIMATION PENDING</div>
  </AbsoluteFill>
);
