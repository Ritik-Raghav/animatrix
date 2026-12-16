import {continueRender, delayRender, staticFile} from 'remotion';

const FILES: [family: string, file: string, weight: string][] = [
  ['Red Hat Display', 'RedHatDisplay-Medium.otf', '500'],
  ['Red Hat Display', 'RedHatDisplay-Bold.otf', '700'],
  ['Red Hat Display', 'RedHatDisplay-ExtraBold.otf', '800'],
  ['Red Hat Display', 'RedHatDisplay-Black.otf', '900'],
  ['JetBrains Mono', 'JetBrainsMono-Medium.otf', '500'],
  ['JetBrains Mono', 'JetBrainsMono-Bold.otf', '700'],
];

let started = false;

/** Load brand fonts from /public before the first frame renders. */
export const loadFonts = () => {
  if (started || typeof document === 'undefined') return;
  started = true;
  const handle = delayRender('Loading brand fonts');
  Promise.all(
    FILES.map(([family, file, weight]) =>
      new FontFace(family, `url(${staticFile(`fonts/${file}`)})`, {weight}).load().then((f) => (document.fonts as unknown as Set<FontFace>).add(f)),
    ),
  )
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error('Font load failed', e);
      continueRender(handle);
    });
};
