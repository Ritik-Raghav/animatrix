// Fixed by Animatrix: rewritten before every check, so edits here are lost.
// `Video` is the whole film on the narration's clock (PLAYBOOK section 4); `Audit` shows video frame 6n at its
// frame n for the layout audit (lesson 10: it keeps the full length so Freeze never clamps).
import React from 'react';
import {AbsoluteFill, Composition, Freeze, Html5Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Audit} from '@kit/Audit';
import {loadFonts} from '@kit/fonts';
import {ShotPlayer} from '@kit/shots';
import {FPS, HEIGHT, LINES, TOTAL_FRAMES, WIDTH} from './timing';
import {Pending, SHOTS} from './Video';

loadFonts();

const Film: React.FC<{audio?: boolean}> = ({audio = true}) => (
  <AbsoluteFill style={{background: '#000'}}>
    <Audit every={6} />
    <ShotPlayer shots={SHOTS} fallback={<Pending />} />
    {audio &&
      LINES.map((l) => (
        <Sequence key={l.id} from={l.startF} durationInFrames={Math.max(1, l.endF - l.startF)} name={l.id} layout="none">
          <Html5Audio src={staticFile('narration.wav')} trimBefore={Math.round(l.sourceStart * FPS)} />
        </Sequence>
      ))}
  </AbsoluteFill>
);

const AuditFilm: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <Freeze frame={Math.min(TOTAL_FRAMES - 1, f * 6)}>
      <Film audio={false} />
    </Freeze>
  );
};

// Keep all motion on the original 60 fps clock when delivering alternate frames.
const HalfRate: React.FC = () => {
  const f = useCurrentFrame();
  return <Freeze frame={f * 2}><Film audio={false} /></Freeze>;
};

export const Root: React.FC = () => (
  <>
    <Composition id="Video" component={Film} durationInFrames={TOTAL_FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} />
    <Composition id="Video30" component={HalfRate} durationInFrames={TOTAL_FRAMES} fps={FPS / 2} width={WIDTH} height={HEIGHT} />
    <Composition id="Audit" component={AuditFilm} durationInFrames={TOTAL_FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} />
  </>
);
