// "You've Never Seen the Present": the full video (step 6). Shots play on the narration's timeline (scenes/*.tsx);
// parts not animated yet show a placeholder, so the whole timeline stays playable.
import React from 'react';
import {AbsoluteFill, Html5Audio, Sequence, staticFile} from 'remotion';
import {Audit} from '../../shared/Audit';
import {NEON} from './look';
import {COLD_SHOTS} from './scenes/ColdOpen';
import {FAST_SHOTS} from './scenes/FastPart';
import {JUMP_SHOTS} from './scenes/Jumps';
import {WINDOW_SHOTS} from './scenes/Window';
import {DELAY_SHOTS} from './scenes/Delay';
import {HOLE_SHOTS} from './scenes/Hole';
import {REWRITE_SHOTS} from './scenes/Rewrite';
import {SYNC_SHOTS} from './scenes/Sync';
import {AHEAD_SHOTS} from './scenes/Ahead';
import {GUESS_SHOTS} from './scenes/Guess';
import {REVEAL_SHOTS} from './scenes/Reveal';
import {ENDING_SHOTS} from './scenes/Ending';
import {ShotPlayer, Shot} from './scenes/shots';
import {FPS, LINES, TOTAL_FRAMES} from './timing';

/** Every shot in order. Batch 1: sections 0–3 (s01–s36); batch 2: sections 4–7 (s37–s71); batch 3: sections 8–11 and the end screen (s72–s97). */
export const SHOTS: Shot[] = [...COLD_SHOTS(), ...FAST_SHOTS(), ...WINDOW_SHOTS(), ...JUMP_SHOTS(), ...HOLE_SHOTS(), ...DELAY_SHOTS(), ...SYNC_SHOTS(), ...REWRITE_SHOTS(), ...AHEAD_SHOTS(), ...GUESS_SHOTS(), ...REVEAL_SHOTS(), ...ENDING_SHOTS()].sort((a, b) => a.from - b.from);


const Pending: React.FC = () => (
  <AbsoluteFill style={{background: NEON.skyTop, alignItems: 'center', justifyContent: 'center'}}>
    <div style={{color: NEON.inkFaint, fontFamily: NEON.counterFont, fontSize: 40, letterSpacing: 6}}>ANIMATION PENDING</div>
  </AbsoluteFill>
);

export const Present: React.FC = () => (
  <AbsoluteFill style={{background: '#000'}}>
    <Audit every={6} />
    <ShotPlayer shots={SHOTS} fallback={<Pending />} />
    {LINES.map((l) => (
      <Sequence key={l.id} from={l.startF} durationInFrames={l.endF - l.startF + 6} name={l.id} layout="none">
        <Html5Audio src={staticFile(`present/lines/${l.id}.wav`)} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const PRESENT = {fps: FPS, frames: TOTAL_FRAMES};
