// Sound probe: when the composition is rendered with --props='{"probe":true}', every frame logs the state of things
// that make sounds and whose timing is computed inside scenes (e.g. each light clock's pulse position), so the sound
// cue sheet uses exactly the animation's timing. tools/probe.py renders the spans and turns the log into events.
import React, {useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender, getInputProps, useCurrentFrame} from 'remotion';

const opacityOf = (el: Element | null) => {
  let o = 1;
  for (let e = el; e && e instanceof Element; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    o *= parseFloat(cs.opacity || '1');
    if (o < 0.01) return 0;
  }
  return o;
};

export const Probe: React.FC = () => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLDivElement>(null);
  const on = Boolean((getInputProps() as {probe?: boolean}).probe);
  useLayoutEffect(() => {
    if (!on || !ref.current) return;
    const root = ref.current.parentElement as HTMLElement;
    const handle = delayRender('sound probe');
    requestAnimationFrame(() => {
      try {
        const clocks: Record<string, [number, number, number]> = {};
        root.querySelectorAll('[data-clock]').forEach((el) => {
          const o = opacityOf(el);
          if (o < 0.05) return;
          clocks[el.getAttribute('data-clock') ?? '?'] = [Number(el.getAttribute('data-pulse')), Math.round(o * 100) / 100, Number(el.getAttribute('data-warm'))];
        });
        if (Object.keys(clocks).length) console.log('PROBE ' + JSON.stringify({f: frame, clocks}));
      } finally {
        continueRender(handle);
      }
    });
  }, [frame, on]);
  return on ? <div ref={ref} style={{display: 'none'}} /> : null;
};
