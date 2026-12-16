// High-quality models for "You've Never Seen the Present" (user, 2026-12-04: "I want better models"). Each model is a
// layered vector drawing (shapes, gradients, highlights, shadows) that takes a Look, so it fits both looks. Local
// coordinates are documented per model; place with <g transform>.
import React from 'react';
import {random} from 'remotion';
import {getLength, getPointAtLength} from '@remotion/paths';
import {GlowF} from './art';
import type {Look} from './look';

// ------------------------------------------------------------------ the see-through head (profile, facing left)
// Local box: about 0..700 × 0..900. The eye sits at about (180, 330); the visual cortex at the back, about (640, 360).

export const HEAD_PATH =
  'M400 40 C520 40 650 120 690 290 C720 420 690 520 640 585 C615 615 600 630 592 660 L600 900 L250 900 L238 760 ' +
  'C232 730 215 712 190 704 C160 696 140 690 128 678 C108 660 98 640 102 618 C104 600 112 592 116 588 ' +
  'C104 580 98 572 100 562 C104 556 112 552 118 550 C108 546 98 540 97 532 C97 522 103 512 108 500 ' +
  'C96 496 84 494 74 490 C60 486 50 476 52 464 C56 440 92 392 118 352 C124 340 124 330 118 318 ' +
  'C112 300 118 282 130 268 C150 220 150 170 180 130 C230 70 310 40 400 40 Z';

const BRAIN_PATH =
  'M220 300 C206 180 304 92 432 86 C562 80 664 170 670 300 C676 382 642 440 602 462 C562 474 522 452 482 458 ' +
  'C432 464 382 482 332 472 C282 462 252 424 250 384 C232 376 220 344 220 300 Z';

/** The visual route: eye → optic nerve → crossover (chiasm) → relay (thalamus) → the visual cortex at the back. */
export const ROUTE_PATH = 'M214 334 C250 360 280 400 304 418 C340 432 392 412 428 398 C490 380 560 372 640 360';

export const SeeThroughHead: React.FC<{look: Look; id: string; p?: number; pulses?: number[]; skull?: boolean}> = ({look, id, p = 1, pulses = [], skull = true}) => {
  const skinFill = look.flat ? '#F4B79E' : '#13265A';
  const skinOp = look.flat ? 0.32 : 0.55;
  const outline = look.flat ? '#FFFFFF' : look.seenSoft;
  const brainA = look.flat ? '#F7A6C4' : '#5B2A86';
  const brainB = look.flat ? '#E77AA6' : '#2B1658';
  const fold = look.flat ? '#D45F8E' : '#8E4FC8';
  return (
    <g>
      <defs>
        {look.glow && <GlowF id={`${id}-g`} std={7} />}
        <linearGradient id={`${id}-brain`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={brainA} />
          <stop offset="1" stopColor={brainB} />
        </linearGradient>
        <radialGradient id={`${id}-skin`} cx="0.35" cy="0.35" r="0.8">
          <stop offset="0" stopColor={skinFill} stopOpacity={skinOp + 0.1} />
          <stop offset="1" stopColor={skinFill} stopOpacity={skinOp - 0.12} />
        </radialGradient>
        <radialGradient id={`${id}-v1`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={look.seen} stopOpacity="0.85" />
          <stop offset="1" stopColor={look.seen} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}-clip`}><path d={HEAD_PATH} /></clipPath>
        <clipPath id={`${id}-bclip`}><path d={BRAIN_PATH} /></clipPath>
      </defs>
      {/* skin */}
      <path d={HEAD_PATH} fill={`url(#${id}-skin)`} />
      <g clipPath={`url(#${id}-clip)`}>
        {/* skull: cranium and a hint of the jaw */}
        {skull && (
          <g opacity={look.flat ? 0.55 : 0.35}>
            <path d="M200 302 C186 168 296 66 432 62 C578 58 694 160 694 306 C694 400 664 470 614 494" fill="none" stroke={look.flat ? '#FFFFFF' : '#9FB4E6'} strokeWidth={10} strokeLinecap="round" />
            <path d="M150 460 C140 420 140 380 150 350" fill="none" stroke={look.flat ? '#FFFFFF' : '#9FB4E6'} strokeWidth={6} />
          </g>
        )}
        {/* brainstem and spinal cord */}
        <path d="M500 450 C510 520 520 580 530 660 L548 900 L592 900 L578 660 C570 580 560 510 550 450 Z" fill={brainB} opacity={0.9} />
        {/* cerebellum, with its fine stripes */}
        <ellipse cx={588} cy={500} rx={74} ry={48} fill={brainB} />
        {Array.from({length: 6}, (_, i) => (
          <path key={i} d={`M${528 + i * 4} ${478 + i * 9} Q588 ${468 + i * 11} ${652 - i * 3} ${482 + i * 8}`} fill="none" stroke={fold} strokeWidth={3} opacity={0.7} />
        ))}
        {/* cerebrum */}
        <path d={BRAIN_PATH} fill={`url(#${id}-brain)`} />
        <g clipPath={`url(#${id}-bclip)`}>
          {/* folds (gyri): meandering sulci, each with a light ridge beside it */}
          {Array.from({length: 26}, (_, i) => {
            const x0 = 250 + (i % 6) * 70 + random(`${id}gx${i}`) * 30, y0 = 120 + Math.floor(i / 6) * 78 + random(`${id}gy${i}`) * 30;
            const a = (random(`${id}ga${i}`) - 0.5) * 1.6 + (i % 2 ? 1.2 : 0.2);
            const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, L = 22, A = 12;
            let d = `M${x0} ${y0}`;
            for (let k = 1; k <= 4; k++) {
              const s = k % 2 ? 1 : -1;
              d += ` q${(ux * L) / 2 + nx * A * s} ${(uy * L) / 2 + ny * A * s} ${ux * L} ${uy * L}`;
            }
            return (
              <g key={i}>
                <path d={d} fill="none" stroke={fold} strokeWidth={5} strokeLinecap="round" opacity={0.7} />
                <path d={d} transform={`translate(${nx * 6} ${ny * 6})`} fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" opacity={look.flat ? 0.22 : 0.1} />
              </g>
            );
          })}
          {/* the big landmarks: lateral fissure and central sulcus */}
          <path d="M296 392 C350 370 410 350 478 336" fill="none" stroke={fold} strokeWidth={7} strokeLinecap="round" opacity={0.9} />
          <path d="M440 90 C430 160 420 230 404 300" fill="none" stroke={fold} strokeWidth={6} strokeLinecap="round" opacity={0.8} />
          {/* top highlight */}
          <path d="M270 200 C320 120 420 100 520 110" fill="none" stroke="#FFFFFF" strokeWidth={10} strokeLinecap="round" opacity={look.flat ? 0.35 : 0.15} />
        </g>
        {/* the visual cortex at the back, lit */}
        <ellipse cx={632} cy={362} rx={70} ry={92} fill={`url(#${id}-v1)`} opacity={p > 0.95 ? 1 : 0.35} />
        {/* the eyeball in its socket, the optic nerve leaving its back */}
        <circle cx={196} cy={334} r={30} fill={look.sclera} />
        <circle cx={196} cy={334} r={30} fill="none" stroke={look.scleraShade} strokeWidth={4} />
        <circle cx={172} cy={334} r={11} fill={look.iris} />
        <circle cx={169} cy={334} r={5} fill="#0B0B14" />
        {/* the route, then its progress and the pulses travelling along it */}
        <path d={ROUTE_PATH} fill="none" stroke={look.nerve} strokeWidth={13} strokeLinecap="round" opacity={0.5} />
        <path d={ROUTE_PATH} fill="none" stroke={look.seen} strokeWidth={7} strokeLinecap="round" pathLength={1} strokeDasharray={`${p} 1`}
          filter={look.glow ? `url(#${id}-g)` : undefined} />
        <ellipse cx={428} cy={398} rx={30} ry={20} fill={look.real} filter={look.glow ? `url(#${id}-g)` : undefined} />
        <circle cx={304} cy={418} r={10} fill={look.real} opacity={0.9} />
      </g>
      {/* outline, ear, the eye on the surface, eyebrow, nostril, lips */}
      <path d={HEAD_PATH} fill="none" stroke={outline} strokeWidth={look.flat ? 6 : 3.5} opacity={0.9} filter={look.glow ? `url(#${id}-g)` : undefined} />
      {/* the ear: a light outline, so the route reads through it */}
      <path d="M446 400 C488 380 516 414 510 462 C506 504 480 524 458 528 C446 530 440 520 446 510 C460 500 474 488 476 462 C478 432 462 418 448 420"
        fill="none" stroke={outline} strokeWidth={3} opacity={0.55} />
      {/* the eyelids over the front of the eye */}
      <path d="M150 318 C164 306 188 306 206 316 L206 322 C188 314 166 314 152 324 Z" fill={look.flat ? '#F4B79E' : '#1D3270'} />
      <path d="M150 318 C164 306 188 306 206 316" fill="none" stroke={outline} strokeWidth={3} />
      <path d="M152 348 C166 354 186 352 202 346" fill="none" stroke={outline} strokeWidth={2.5} opacity={0.8} />
      <path d="M132 292 C148 282 172 282 196 290" fill="none" stroke={look.flat ? '#5A3A2A' : outline} strokeWidth={6} strokeLinecap="round" opacity={0.85} />
      <path d="M78 486 C90 480 100 482 106 490" fill="none" stroke={outline} strokeWidth={2.5} opacity={0.7} />
      <path d="M100 562 C108 560 114 558 118 552" fill="none" stroke={outline} strokeWidth={2.5} opacity={0.7} />
      {pulses.map((u, i) => {
        // exact points along ROUTE_PATH for the travelling pulses
        const {x, y} = getPointAtLength(ROUTE_PATH, getLength(ROUTE_PATH) * Math.max(0, Math.min(1, u))) ?? {x: 214, y: 334};
        return <circle key={i} cx={x} cy={y} r={11 - i} fill={look.seenSoft} filter={look.glow ? `url(#${id}-g)` : undefined} />;
      })}
    </g>
  );
};

// ------------------------------------------------------------------ a face, front view
// Local: centred on (0, 0), about 360 wide × 470 tall (crown at -250, chin at +215). gx, gy: gaze (-1..1).

export const FaceFront: React.FC<{look: Look; id: string; gx?: number; gy?: number; smile?: number; blink?: number}> = ({look, id, gx = 0, gy = 0, smile = 0.3, blink = 0}) => {
  const P = look.person;
  const lid = Math.max(0, Math.min(1, blink));
  const eye = (cx: number) => (
    <g>
      <ellipse cx={cx} cy={-30} rx={36} ry={22 * (1 - lid * 0.92)} fill="#FFFFFF" />
      <clipPath id={`${id}-ec${cx}`}><ellipse cx={cx} cy={-30} rx={36} ry={22 * (1 - lid * 0.92)} /></clipPath>
      <g clipPath={`url(#${id}-ec${cx})`}>
        <circle cx={cx + gx * 16} cy={-30 + gy * 8} r={16} fill={look.iris} />
        <circle cx={cx + gx * 16} cy={-30 + gy * 8} r={7.5} fill="#0B0B14" />
        <circle cx={cx + gx * 16 - 5} cy={-30 + gy * 8 - 6} r={3.5} fill="#FFFFFF" />
        <path d={`M${cx - 38} ${-52} Q${cx} ${-70} ${cx + 38} ${-52} V${-30 - 22 * (1 - lid)} Q${cx} ${-30 - 26 * (1 - lid)} ${cx - 38} ${-30 - 22 * (1 - lid)} Z`} fill={P.skinShade} opacity={0.45} />
      </g>
      <path d={`M${cx - 38} -30 Q${cx} ${-56 + lid * 26} ${cx + 38} -30`} fill="none" stroke="#2A1A14" strokeWidth={3.5} strokeLinecap="round" />
    </g>
  );
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-skin`} cx="0.42" cy="0.38" r="0.75">
          <stop offset="0" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skinShade} />
        </radialGradient>
      </defs>
      {/* neck and hoodie */}
      <path d="M-62 160 L-58 240 H58 L62 160 Z" fill={P.skinShade} />
      <path d="M-230 330 Q-210 240 -80 222 L0 250 L80 222 Q210 240 230 330 Z" fill={P.top} />
      <path d="M-80 222 L0 250 L80 222" fill="none" stroke={P.topShade} strokeWidth={8} />
      {/* ears */}
      <ellipse cx={-176} cy={-14} rx={26} ry={44} fill={P.skinShade} />
      <ellipse cx={176} cy={-14} rx={26} ry={44} fill={P.skinShade} />
      {/* head */}
      <path d="M0 -250 C120 -250 182 -160 182 -40 C182 80 120 210 0 215 C-120 210 -182 80 -182 -40 C-182 -160 -120 -250 0 -250 Z" fill={`url(#${id}-skin)`} />
      {/* cheeks */}
      <ellipse cx={-104} cy={60} rx={40} ry={24} fill="#FF7A7A" opacity={look.flat ? 0.22 : 0.12} />
      <ellipse cx={104} cy={60} rx={40} ry={24} fill="#FF7A7A" opacity={look.flat ? 0.22 : 0.12} />
      {/* hair */}
      <path d="M-182 -60 C-196 -200 -100 -290 10 -286 C130 -282 200 -200 184 -70 C176 -110 156 -150 120 -170 C100 -150 70 -146 50 -160 C30 -140 0 -136 -24 -152 C-50 -128 -90 -130 -110 -150 C-140 -130 -168 -100 -182 -60 Z" fill={P.hair} />
      <path d="M-120 -230 C-60 -270 40 -270 110 -236" fill="none" stroke="#FFFFFF" strokeWidth={6} opacity={0.18} strokeLinecap="round" />
      {/* brows, eyes */}
      <path d="M-104 -84 Q-70 -100 -36 -88" fill="none" stroke={P.hair} strokeWidth={10} strokeLinecap="round" />
      <path d="M36 -88 Q70 -100 104 -84" fill="none" stroke={P.hair} strokeWidth={10} strokeLinecap="round" />
      {eye(-70)}
      {eye(70)}
      {/* nose: shade on one side, nostrils */}
      <path d="M8 -20 C14 20 26 50 30 70 C22 80 8 82 -2 78" fill="none" stroke={P.skinShade} strokeWidth={6} strokeLinecap="round" />
      <ellipse cx={-14} cy={80} rx={9} ry={5} fill={P.skinShade} />
      <ellipse cx={20} cy={80} rx={9} ry={5} fill={P.skinShade} />
      {/* mouth */}
      <path d={`M-52 ${128} Q0 ${128 + 34 * smile} 52 ${128}`} fill="none" stroke="#8A3A3A" strokeWidth={8} strokeLinecap="round" />
      <path d={`M-30 ${142 + 20 * smile} Q0 ${150 + 22 * smile} 30 ${142 + 20 * smile}`} fill="none" stroke={P.skinShade} strokeWidth={4} opacity={0.6} strokeLinecap="round" />
    </g>
  );
};

// ------------------------------------------------------------------ hands (clapping), front view
// Local: centred on (0, 0) between the palms; open: 0 (together) .. 1 (apart).

const Hand: React.FC<{look: Look; id: string; side: -1 | 1}> = ({look, id, side}) => {
  const P = look.person;
  return (
    <g transform={`scale(${side} 1)`}>
      <defs>
        <linearGradient id={`${id}-h${side}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skinShade} />
        </linearGradient>
      </defs>
      {/* wrist and sleeve */}
      <rect x={18} y={150} width={92} height={90} rx={30} fill={P.skinShade} />
      <rect x={6} y={220} width={118} height={140} rx={28} fill={P.top} />
      {/* palm (side view, thumb towards the viewer) */}
      <path d="M20 -40 C10 40 14 120 40 168 C70 196 110 190 118 150 C126 100 120 20 112 -40 Z" fill={`url(#${id}-h${side})`} />
      {/* fingers */}
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={24 + i * 22} y={-170 + Math.abs(i - 1.5) * 18} width={22} height={150 - Math.abs(i - 1.5) * 14} rx={11} fill={i === 0 ? P.skin : P.skinShade} />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <path key={`k${i}`} d={`M${28 + i * 22} ${-96 + Math.abs(i - 1.5) * 18} h14`} stroke={P.skinShade} strokeWidth={2.5} opacity={0.6} />
      ))}
      {/* thumb */}
      <path d="M30 20 C0 -10 -18 -40 -8 -64 C2 -84 26 -70 34 -46 C40 -24 42 0 40 20 Z" fill={P.skin} />
      <path d="M-8 -64 C2 -84 26 -70 34 -46" fill="none" stroke={P.rim} strokeWidth={3} opacity={0.5} />
    </g>
  );
};

export const ClapHands: React.FC<{look: Look; id: string; open?: number}> = ({look, id, open = 0.5}) => (
  <g>
    <g transform={`translate(${-18 - 120 * open} 0) rotate(${-6 - 8 * open})`}><Hand look={look} id={`${id}-l`} side={-1} /></g>
    <g transform={`translate(${18 + 120 * open} 0) rotate(${6 + 8 * open})`}><Hand look={look} id={`${id}-r`} side={1} /></g>
  </g>
);

// ------------------------------------------------------------------ a forearm and hand on a table (seen from above)
// Local: elbow at (0, 0), hand to the right, about 1300 long × 220 wide.

export const Forearm: React.FC<{look: Look; id: string}> = ({look, id}) => {
  const P = look.person;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-arm`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skinShade} />
        </linearGradient>
      </defs>
      <path d="M-40 -90 C300 -110 700 -80 980 -60 L990 60 C700 80 300 110 -40 110 Z" fill={P.top} />
      <path d="M140 -96 C500 -96 800 -70 1000 -56 L1010 56 C800 70 500 100 140 104 Z" fill={`url(#${id}-arm)`} />
      {/* hand */}
      <path d="M1000 -58 C1080 -70 1160 -66 1210 -40 C1250 -20 1252 20 1212 40 C1160 64 1080 68 1000 58 Z" fill={`url(#${id}-arm)`} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={1200} y={-46 + i * 25} width={120 - Math.abs(i - 1.5) * 18} height={22} rx={11} fill={P.skin} />
      ))}
      <path d="M1030 -52 C1080 -90 1150 -100 1186 -86 C1204 -78 1198 -62 1180 -60 C1140 -58 1090 -48 1056 -34 Z" fill={P.skin} />
      <path d="M1100 -80 C1140 -92 1170 -92 1186 -86" fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={0.3} strokeLinecap="round" />
      {/* a vein and the wrist crease, a highlight */}
      <path d="M300 -20 C500 -10 700 -16 900 -6" fill="none" stroke={P.skinShade} strokeWidth={4} opacity={0.4} />
      <path d="M990 -50 C995 -10 995 20 990 50" fill="none" stroke={P.skinShade} strokeWidth={4} opacity={0.6} />
      <path d="M200 -84 C500 -86 800 -64 990 -50" fill="none" stroke="#FFFFFF" strokeWidth={6} opacity={0.25} strokeLinecap="round" />
    </g>
  );
};

// ------------------------------------------------------------------ your own nose, seen from your eye (first person)

export const NoseView: React.FC<{look: Look; id: string; vis?: number}> = ({look, id, vis = 1}) => {
  const P = look.person;
  return (
    <g opacity={vis}>
      <defs>
        <radialGradient id={`${id}-n`} cx="0.5" cy="0.2" r="0.8">
          <stop offset="0" stopColor={P.skin} stopOpacity="0.85" />
          <stop offset="1" stopColor={P.skinShade} stopOpacity="0.7" />
        </radialGradient>
        <filter id={`${id}-soft`} filterUnits="userSpaceOnUse" x={0} y={0} width={1920} height={1080}><feGaussianBlur stdDeviation={18} /></filter>
      </defs>
      {/* the soft shape of the nose rising into the bottom-right of the view, and the cheek edge */}
      <g filter={`url(#${id}-soft)`}>
        <path d="M1180 1080 C1160 920 1120 780 1090 700 C1120 690 1180 700 1230 760 C1290 840 1330 960 1340 1080 Z" fill={`url(#${id}-n)`} />
        <path d="M1500 1080 C1540 960 1640 880 1920 860 V1080 Z" fill={P.skinShade} opacity={0.55} />
      </g>
    </g>
  );
};

// ------------------------------------------------------------------ a gorilla (a person in a suit), standing
// Local: feet at (0, 0), about 300 wide × 420 tall. beat: 0..1 chest-thump arm raise.

export const Gorilla: React.FC<{look: Look; id: string; beat?: number}> = ({look, id, beat = 0}) => {
  // beat 0 = standing, arms hanging to the ground; 1 = both cupped hands on the chest (the chest-beat)
  const fur = '#2A2A33', furHi = '#4C4C5C', skin = '#4E4344', skinHi = '#6A5C5C', plate = '#5A5A6A';
  const mix = (a: number, b: number) => a + (b - a) * beat;
  const arm = (side: -1 | 1) => {
    const sx = side * 118, sy = -300;
    const ex = side * mix(176, 214), ey = mix(-178, -214);
    const hx = side * mix(166, 52), hy = mix(-40, -262 + (side === 1 ? 8 : -8));
    return (
      <g>
        <path d={`M${sx} ${sy} L${ex} ${ey} L${hx} ${hy}`} fill="none" stroke={fur} strokeWidth={74} strokeLinecap="round" strokeLinejoin="round" />
        <path d={`M${sx - side * 10} ${sy - 12} L${ex - side * 14} ${ey}`} fill="none" stroke={furHi} strokeWidth={16} strokeLinecap="round" opacity={0.35} />
        <ellipse cx={hx} cy={hy + mix(4, 0)} rx={mix(40, 34)} ry={mix(24, 30)} fill={skin} />
        {[-18, -4, 10, 24].map((k) => <circle key={k} cx={hx + side * k * mix(0.9, 0.2)} cy={hy + mix(-10, k * 0.9 - 4)} r={7} fill={skinHi} />)}
      </g>
    );
  };
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-fur`} cx="0.38" cy="0.28" r="0.85">
          <stop offset="0" stopColor={furHi} />
          <stop offset="1" stopColor={fur} />
        </radialGradient>
      </defs>
      <ellipse cx={0} cy={4} rx={170} ry={16} fill="#000" opacity={0.25} />
      {/* short, bent legs */}
      <path d="M-104 -116 C-124 -60 -112 -16 -80 0 H-22 C-30 -40 -34 -80 -44 -104 Z" fill={`url(#${id}-fur)`} />
      <path d="M104 -116 C124 -60 112 -16 80 0 H22 C30 -40 34 -80 44 -104 Z" fill={`url(#${id}-fur)`} />
      <ellipse cx={-62} cy={-2} rx={34} ry={10} fill={skin} /><ellipse cx={62} cy={-2} rx={34} ry={10} fill={skin} />
      {/* torso: broad, hunched shoulders and a pot belly */}
      <path d="M-140 -150 C-166 -276 -116 -352 0 -362 C116 -352 166 -276 140 -150 C126 -96 72 -82 0 -82 C-72 -82 -126 -96 -140 -150 Z" fill={`url(#${id}-fur)`} />
      {Array.from({length: 18}, (_, i) => {
        const a = Math.PI * (1.08 + 0.84 * (i / 17)), r = 150 + random(`${id}t${i}`) * 10;
        const x = Math.cos(a) * r, y = -230 + Math.sin(a) * r * 0.86;
        return <path key={i} d={`M${x} ${y} l${Math.cos(a) * 12} ${Math.sin(a) * 12}`} stroke={furHi} strokeWidth={5} strokeLinecap="round" opacity={0.55} />;
      })}
      <ellipse cx={-46} cy={-250} rx={50} ry={40} fill={plate} opacity={0.9} />
      <ellipse cx={46} cy={-250} rx={50} ry={40} fill={plate} opacity={0.9} />
      <ellipse cx={0} cy={-150} rx={72} ry={56} fill={plate} opacity={0.55} />
      {arm(-1)}
      {arm(1)}
      {/* head, low between the shoulders: a pointed crest, a heavy brow, a broad flat nose */}
      <path d="M-80 -350 C-94 -440 -44 -496 0 -506 C44 -496 94 -440 80 -350 C70 -310 -70 -310 -80 -350 Z" fill={`url(#${id}-fur)`} />
      <path d="M-60 -408 C-30 -422 30 -422 60 -408 C68 -368 62 -332 42 -314 C22 -300 -22 -300 -42 -314 C-62 -332 -68 -368 -60 -408 Z" fill={skin} />
      <path d="M-36 -350 C-30 -330 -16 -322 0 -322 C16 -322 30 -330 36 -350" fill={skinHi} opacity={0.5} />
      <path d="M-66 -412 Q0 -440 66 -412 L60 -394 Q0 -414 -60 -394 Z" fill="#17171D" />
      {[-22, 22].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={-384} rx={10} ry={8} fill="#3A2A22" />
          <circle cx={x} cy={-384} r={5} fill="#0E0B0A" />
          <circle cx={x - 3} cy={-387} r={2} fill="#FFFFFF" opacity={0.9} />
        </g>
      ))}
      <path d="M-26 -372 C-32 -350 -22 -340 0 -340 C22 -340 32 -350 26 -372 Z" fill={skinHi} />
      <ellipse cx={-11} cy={-350} rx={8} ry={6} fill="#241C1C" /><ellipse cx={11} cy={-350} rx={8} ry={6} fill="#241C1C" />
      <path d="M-28 -322 Q0 -314 28 -322" fill="none" stroke="#241C1C" strokeWidth={4} strokeLinecap="round" />
      <path d="M-64 -404 C-56 -452 -18 -480 8 -484" fill="none" stroke={look.flat ? '#FFFFFF' : look.seenSoft} strokeWidth={3} opacity={0.35} />
    </g>
  );
};

// ------------------------------------------------------------------ an octopus (cute but true: horizontal slit pupils)
// Local: centred on the mantle at (0, 0); about 520 wide × 620 tall. t: seconds (tentacle sway, blink).

export const Octopus: React.FC<{look: Look; id: string; t?: number}> = ({look, id, t = 0}) => {
  const body = look.flat ? '#FF7F9E' : '#C2457E', shade = look.flat ? '#E05A80' : '#8A2A5A', hi = look.flat ? '#FFB3C6' : '#E77AA8';
  const blink = (t % 3.2) > 3.05 ? 0.15 : 1;
  // one tapering, curling arm as a filled outline built from a curve sampled along its length
  const armShape = (i: number) => {
    const th = Math.PI * (0.06 + 0.88 * (i / 7)); // fan from right (0) to left (π), downwards
    const dx = Math.cos(th), dy = Math.sin(th), nx = -dy, ny = dx;
    const sway = Math.sin(t * 1.4 + i * 0.8) * 0.25;
    const curl = i < 4 ? -1 : 1;
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 24; k++) {
      const u = k / 24;
      const along = 60 + u * 300;
      const bend = Math.sin(u * Math.PI * 1.1 + sway) * 50 * u + curl * u * u * u * 120;
      const x = dx * along + nx * bend, y = 110 + dy * along * 0.75 + ny * bend;
      pts.push([x, y, 26 * (1 - u) + 4]);
    }
    const left = pts.map(([x, y, w], k) => {
      const [x2, y2] = pts[Math.min(k + 1, pts.length - 1)], [x1, y1] = pts[Math.max(k - 1, 0)];
      const tx = x2 - x1, ty = y2 - y1, l = Math.hypot(tx, ty) || 1;
      return [x - (ty / l) * w, y + (tx / l) * w, x + (ty / l) * w, y - (tx / l) * w];
    });
    const d = 'M' + left.map((p) => `${p[0]} ${p[1]}`).join(' L') + ' L' + left.slice().reverse().map((p) => `${p[2]} ${p[3]}`).join(' L') + ' Z';
    const suckers = pts.filter((_, k) => k > 2 && k < 21 && k % 3 === 0).map(([x, y, w], k) => <circle key={k} cx={x} cy={y} r={Math.max(2.5, w * 0.32)} fill={hi} opacity={0.85} />);
    return <g key={i}><path d={d} fill={body} stroke={shade} strokeWidth={4} strokeLinejoin="round" />{suckers}</g>;
  };
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-o`} cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor={hi} />
          <stop offset="0.6" stopColor={body} />
          <stop offset="1" stopColor={shade} />
        </radialGradient>
      </defs>
      {/* the back arms first, then the front ones */}
      {[3, 4, 2, 5, 1, 6, 0, 7].map(armShape)}
      {/* the web where the arms meet */}
      <ellipse cx={0} cy={118} rx={150} ry={46} fill={shade} />
      {/* mantle: the big rounded body, tilted back */}
      <path d="M-170 70 C-210 -110 -130 -300 10 -310 C150 -300 220 -120 180 70 C140 130 -130 130 -170 70 Z" fill={`url(#${id}-o)`} />
      {[[-90, -180, 20], [70, -220, 16], [120, -110, 22], [-130, -70, 14], [10, -250, 10]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={shade} opacity={0.45} />)}
      {/* eyes on the sides, with horizontal slit pupils */}
      {[-100, 100].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={40} rx={44} ry={44 * blink} fill="#FFF6E8" />
          <rect x={x - 26} y={34} width={52} height={12 * blink} rx={6} fill="#1A1A2E" />
          <circle cx={x - 14} cy={24} r={7 * blink} fill="#FFFFFF" />
          <path d={`M${x - 48} ${8} Q${x} ${-20} ${x + 48} ${8}`} fill="none" stroke={shade} strokeWidth={8} strokeLinecap="round" />
        </g>
      ))}
      <path d="M-120 -240 C-60 -290 40 -292 100 -262" fill="none" stroke="#FFFFFF" strokeWidth={10} opacity={0.3} strokeLinecap="round" />
    </g>
  );
};

// ------------------------------------------------------------------ the hollow mask on a stand
// Local: centred on (0, 0); about 420 × 560. turn: 0 = front (convex), 1 = back (hollow, still looks convex).

export const Mask: React.FC<{look: Look; id: string; turn?: number}> = ({look, id, turn = 0}) => {
  const sx = Math.cos(turn * Math.PI);
  const base = look.flat ? '#FFF1E6' : '#D9E2F5', shade = look.flat ? '#E8C9B8' : '#8F9CC0', deep = look.flat ? '#C9A493' : '#5D6A92';
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-m`} cx={sx > 0 ? '0.4' : '0.6'} cy="0.35" r="0.8">
          <stop offset="0" stopColor={base} />
          <stop offset="1" stopColor={shade} />
        </radialGradient>
      </defs>
      <rect x={-14} y={250} width={28} height={200} fill={look.furniture} />
      <ellipse cx={0} cy={452} rx={110} ry={20} fill={look.furniture} />
      <g transform={`scale(${Math.max(0.06, Math.abs(sx))} 1)`}>
        <path d="M0 -280 C150 -280 200 -140 196 0 C190 150 120 270 0 280 C-120 270 -190 150 -196 0 C-200 -140 -150 -280 0 -280 Z" fill={`url(#${id}-m)`} />
        {/* the face's relief: brows, eye holes, nose, lips, chin, shaded as if lit from the upper left */}
        <path d="M-120 -70 Q-70 -100 -24 -80" fill="none" stroke={shade} strokeWidth={14} strokeLinecap="round" />
        <path d="M24 -80 Q70 -100 120 -70" fill="none" stroke={shade} strokeWidth={14} strokeLinecap="round" />
        <ellipse cx={-70} cy={-30} rx={40} ry={22} fill={deep} />
        <ellipse cx={70} cy={-30} rx={40} ry={22} fill={deep} />
        <path d="M0 -60 C14 0 30 50 36 80 C24 96 -24 96 -36 80 C-30 50 -14 0 0 -60 Z" fill={shade} />
        <path d="M0 -60 C-14 0 -30 50 -36 80" fill="none" stroke="#FFFFFF" strokeWidth={6} opacity={0.6} />
        <path d="M-60 150 Q0 130 60 150 Q0 186 -60 150 Z" fill={deep} />
        <path d="M-50 200 Q0 230 50 200" fill="none" stroke={shade} strokeWidth={10} strokeLinecap="round" />
      </g>
    </g>
  );
};

// ------------------------------------------------------------------ a drop tower with a net (the free-fall study)
// Local: tower base at (0, 0), about 420 wide × 820 tall; net to the right. fall: 0..1 (the faller's height).

export const DropTower: React.FC<{look: Look; id: string; fall?: number; children?: React.ReactNode}> = ({look, id, fall = 0.4, children}) => {
  const steel = look.flat ? '#8A6FD0' : '#2A3F70', steelHi = look.flat ? '#B9A3F0' : '#4A6AB0';
  return (
    <g>
      {/* lattice tower */}
      <rect x={-60} y={-820} width={16} height={820} fill={steel} />
      <rect x={44} y={-820} width={16} height={820} fill={steel} />
      {Array.from({length: 14}, (_, i) => (
        <g key={i} stroke={steelHi} strokeWidth={5} opacity={0.8}>
          <line x1={-52} y1={-i * 58} x2={52} y2={-(i + 1) * 58} />
          <line x1={52} y1={-i * 58} x2={-52} y2={-(i + 1) * 58} />
        </g>
      ))}
      {/* platform and arm over the net */}
      <rect x={-80} y={-840} width={400} height={24} rx={6} fill={steelHi} />
      <rect x={290} y={-840} width={14} height={60} fill={steel} />
      {/* the net */}
      <path d="M140 -40 Q320 20 500 -40" fill="none" stroke={look.flat ? '#FFFFFF' : look.seenSoft} strokeWidth={6} />
      {Array.from({length: 9}, (_, i) => <line key={i} x1={160 + i * 40} y1={-30 + Math.sin((i / 8) * Math.PI) * 20} x2={170 + i * 40} y2={-60} stroke={look.flat ? '#FFFFFF' : look.seenSoft} strokeWidth={2} opacity={0.6} />)}
      <rect x={130} y={-70} width={12} height={70} fill={steel} /><rect x={498} y={-70} width={12} height={70} fill={steel} />
      {/* the faller (a child element placed at the falling height) */}
      <g transform={`translate(${320} ${-780 + fall * 690})`}>{children}</g>
    </g>
  );
};

// ------------------------------------------------------------------ a dusk street with depth

export const Street: React.FC<{look: Look; id: string}> = ({look, id}) => {
  const bld = (x: number, w: number, h: number, i: number, depth: number) => {
    const c = depth === 0 ? look.hillNear : depth === 1 ? look.hillMid : look.hillFar;
    return (
      <g key={`${depth}-${i}`}>
        <rect x={x} y={760 - h} width={w} height={h} fill={c} />
        <rect x={x} y={760 - h} width={w} height={14} fill={look.flat ? '#FFFFFF' : look.seen} opacity={0.12} />
        {Array.from({length: Math.floor(h / 70) * Math.floor(w / 60)}, (_, j) => {
          const cols = Math.floor(w / 60);
          const wx = x + 18 + (j % cols) * 60, wy = 790 - h + Math.floor(j / cols) * 70;
          const lit = random(`${id}w${depth}${i}${j}`) > 0.45;
          return <rect key={j} x={wx} y={wy} width={30} height={40} rx={3} fill={lit ? look.lamp : c} opacity={lit ? (depth === 0 ? 0.9 : 0.6) : 1} stroke={look.flat ? 'none' : '#000'} strokeOpacity={0.2} />;
        })}
      </g>
    );
  };
  return (
    <g>
      {Array.from({length: 10}, (_, i) => bld(i * 200 - 40, 150, 380 + random(`${id}f${i}`) * 200, i, 2))}
      {Array.from({length: 7}, (_, i) => bld(i * 290 - 60, 230, 280 + random(`${id}m${i}`) * 220, i, 1))}
      {/* pavement, road, kerb, street lamps */}
      <rect x={0} y={760} width={1920} height={320} fill={look.floor} />
      <rect x={0} y={760} width={1920} height={20} fill={look.furnitureLit} opacity={0.6} />
      {[200, 760, 1320, 1880].map((x, i) => (
        <g key={i}>
          <rect x={x - 5} y={500} width={10} height={262} fill={look.furniture} />
          <path d={`M${x} 500 q0 -40 50 -40`} fill="none" stroke={look.furniture} strokeWidth={10} />
          <ellipse cx={x + 52} cy={466} rx={22} ry={10} fill={look.realHot} />
          <path d={`M${x + 30} 470 L${x - 60} 760 H${x + 160} L${x + 74} 470 Z`} fill={look.lamp} opacity={look.flat ? 0.18 : 0.1} />
        </g>
      ))}
    </g>
  );
};

// ------------------------------------------------------------------ a raised right hand, seen from behind (the catch)
// Local: the wrist at (0, 0), fingers up; about 150 wide × 230 tall when open. close: 0 open .. 1 closed round a ball
// held in front of the palm (away from us). Light comes from the right (the lamp).

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const RaisedHand: React.FC<{look: Look; id: string; close?: number; palm?: boolean}> = ({look, id, close = 0, palm = false}) => {
  const P = look.person;
  const c = clamp01(close);
  const KN = -112; // the knuckle line
  const fingers = [
    {x: -35, w: 25, len: 86, a: -10},
    {x: -11, w: 26, len: 98, a: -3},
    {x: 13, w: 25, len: 90, a: 4},
    {x: 35, w: 21, len: 70, a: 12},
  ];
  const rim = look.flat ? '#FFFFFF' : look.realHot;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sk`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={P.skinShade} />
          <stop offset="0.65" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skin} />
        </linearGradient>
      </defs>
      {/* thumb, on the left: out to the side when open, wrapped round the ball when closed */}
      <g transform={`translate(-40 -38) rotate(${mix(-58, -18, c)})`}>
        <rect x={-15} y={-mix(80, 58, c)} width={30} height={mix(80, 58, c) + 18} rx={15} fill={`url(#${id}-sk)`} />
        <path d={`M-9 ${-mix(80, 58, c) * 0.5} q9 -3 18 0`} fill="none" stroke={P.skinShade} strokeWidth={2} opacity={0.7} />
        <rect x={-8} y={-mix(80, 58, c) + 4} width={16} height={18 * (1 - c * 0.5)} rx={7} fill="#F7D3C0" opacity={0.8} />
      </g>
      {/* fingers: they shorten as they curl away from us over the ball; the nails turn away, the bent joints show */}
      {fingers.map((fg, i) => {
        const L = fg.len * mix(1, 0.3, c);
        return (
          <g key={i} transform={`translate(${fg.x} ${KN + 8}) rotate(${fg.a * (1 - c * 0.7)})`}>
            <rect x={-fg.w / 2} y={-L} width={fg.w} height={L + 16} rx={fg.w / 2} fill={`url(#${id}-sk)`} />
            {c < 0.7 && [0.4, 0.7].map((k) => (
              <path key={k} d={`M${-fg.w * 0.32} ${-L * k} q${fg.w * 0.32} -3 ${fg.w * 0.64} 0`} fill="none" stroke={P.skinShade} strokeWidth={2} opacity={0.7 * (1 - c)} />
            ))}
            {!palm && <rect x={-fg.w * 0.3} y={-L + 3} width={fg.w * 0.6} height={Math.max(0, fg.len * 0.19 * (1 - c * 1.5))} rx={fg.w * 0.25} fill="#F7D3C0" opacity={0.85} />}
            {c > 0.2 && <ellipse cx={0} cy={-L + 3} rx={fg.w * 0.52} ry={fg.w * 0.4 * c} fill={P.skin} />}
            <path d={`M${fg.w * 0.3} ${-L + fg.w * 0.6} V-2`} stroke={rim} strokeWidth={2.5} opacity={0.35} strokeLinecap="round" />
          </g>
        );
      })}
      {/* the back of the hand, over the bases of the fingers */}
      <path d="M-36 4 C-46 -30 -54 -80 -49 -110 Q-30 -124 -8 -122 Q16 -125 31 -119 Q47 -115 51 -104 C54 -70 48 -30 38 4 Z" fill={`url(#${id}-sk)`} />
      {!palm && fingers.map((fg, i) => <ellipse key={`k${i}`} cx={fg.x} cy={KN - 2 + Math.abs(i - 1.5) * 2} rx={fg.w * 0.42} ry={7} fill={P.skin} opacity={0.9} />)}
      {palm && <path d="M-40 -96 Q0 -84 44 -100 M-44 -62 Q-6 -52 30 -76 M-30 -6 Q-20 -40 -2 -60" fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.75} strokeLinecap="round" />}
      {/* tendons fanning from the wrist to the knuckles, and the lamp's warm rim on the right */}
      {!palm && fingers.map((fg, i) => <path key={`t${i}`} d={`M${fg.x * 0.35} -8 Q${fg.x * 0.7} -60 ${fg.x} ${KN + 8}`} fill="none" stroke={P.skinShade} strokeWidth={2} opacity={0.22 * (1 - 0.6 * c)} />)}
      <path d="M40 -12 C45 -40 48 -74 46 -102" fill="none" stroke={look.flat ? '#FFFFFF' : look.realHot} strokeWidth={3.5} opacity={0.5} strokeLinecap="round" />
      <rect x={-34} y={-6} width={70} height={34} rx={12} fill={`url(#${id}-sk)`} />
    </g>
  );
};

// ------------------------------------------------------------------ a thumbs-up held out at arm's length (first person)
// Local: the thumb tip at (0, 0); the fist below it, the forearm and sleeve running down towards you (wider with
// perspective) to about y = 900. Side-on fist: four curled fingers stacked, their knuckles on the right.

export const ThumbsUp: React.FC<{look: Look; id: string}> = ({look, id}) => {
  const P = look.person;
  const warm = look.flat ? look.lamp : '#FFB238';
  const bars = [
    {y: 128, h: 66, x0: -104, x1: 96},
    {y: 190, h: 62, x0: -98, x1: 100},
    {y: 248, h: 58, x0: -90, x1: 96},
    {y: 302, h: 52, x0: -78, x1: 86},
  ];
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sk`} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={P.skinShade} />
          <stop offset="0.6" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skin} />
        </linearGradient>
        <linearGradient id={`${id}-sl`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={P.topShade} />
          <stop offset="0.7" stopColor={P.top} />
          <stop offset="1" stopColor={P.topShade} />
        </linearGradient>
      </defs>
      {/* the sleeve, coming towards you, and the cuff */}
      <path d="M-104 430 L-300 920 L300 920 L132 430 Z" fill={`url(#${id}-sl)`} />
      <path d="M-40 520 Q-90 700 -150 900 M70 520 Q110 700 150 900" fill="none" stroke={P.topShade} strokeWidth={6} opacity={0.5} />
      <path d="M-104 430 Q14 412 132 430 L142 470 Q14 452 -114 472 Z" fill={P.topShade} />
      {/* wrist and the back of the hand behind the fingers (it faces right) */}
      <path d="M-78 330 C-84 372 -90 410 -92 440 L118 440 C116 404 118 368 122 328 Z" fill={`url(#${id}-sk)`} />
      <path d="M-70 410 Q14 398 106 408" fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.4} />
      <path d="M60 120 C110 120 140 150 140 220 C142 280 134 320 122 344 L70 344 Z" fill={P.skinShade} />
      <path d="M128 150 C140 190 142 260 132 320" fill="none" stroke={warm} strokeWidth={4} opacity={0.5} strokeLinecap="round" />
      {/* four curled fingers, stacked: nails tucked in on the left, the bent knuckles on the right */}
      {bars.map((b, i) => (
        <g key={i}>
          <rect x={b.x0} y={b.y} width={b.x1 - b.x0} height={b.h} rx={b.h / 2} fill={`url(#${id}-sk)`} />
          <path d={`M${b.x0 + 30} ${b.y + 4} Q${(b.x0 + b.x1) / 2} ${b.y - 2} ${b.x1 - 24} ${b.y + 6}`} fill="none" stroke="#FFFFFF" strokeWidth={3} opacity={0.22} />
          <path d={`M${b.x0 + b.h * 0.55} ${b.y + b.h * 0.18} q-8 ${b.h * 0.32} 0 ${b.h * 0.64}`} fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.7} />
          <ellipse cx={b.x0 + b.h * 0.3} cy={b.y + b.h / 2} rx={b.h * 0.2} ry={b.h * 0.28} fill="#F7D3C0" opacity={0.85} />
          <path d={`M${b.x1 - 30} ${b.y + 10} q12 ${b.h * 0.35} 0 ${b.h * 0.8}`} fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.55} />
          <path d={`M${b.x1 - 6} ${b.y + 12} q8 ${b.h * 0.3} 0 ${b.h * 0.7}`} fill="none" stroke={warm} strokeWidth={3} opacity={0.4} />
          <path d={`M${b.x0 + 4} ${b.y + b.h} H${b.x1 - 10}`} stroke={P.skinShade} strokeWidth={3} opacity={i < 3 ? 0.55 : 0} />
        </g>
      ))}
      {/* the thumb: rising from the top of the fist, the nail facing you */}
      <path d="M-72 150 C-80 90 -58 20 -36 -6 C-22 -20 22 -22 34 -2 C48 22 40 90 34 150 Z" fill={`url(#${id}-sk)`} />
      <path d="M-62 120 C-58 100 -50 80 -44 64" fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.6} />
      <path d="M-46 76 Q-6 64 30 74" fill="none" stroke={P.skinShade} strokeWidth={3} opacity={0.6} />
      <path d="M-26 6 C-24 -6 18 -8 22 6 L20 44 C10 52 -16 52 -24 44 Z" fill="#F7D3C0" />
      <path d="M-22 40 C-10 46 8 46 18 40" fill="none" stroke="#E9B39C" strokeWidth={2.5} />
      <path d="M-16 4 Q-2 -2 12 4" fill="none" stroke="#FFFFFF" strokeWidth={3} opacity={0.6} strokeLinecap="round" />
      <path d="M38 10 C46 40 44 100 38 140" fill="none" stroke={warm} strokeWidth={4} opacity={0.5} strokeLinecap="round" />
    </g>
  );
};

// ------------------------------------------------------------------ a hand pointing with the index finger (side view)
// Local: the fingertip at (0, 0), pointing to -x; the fist, wrist and sleeve run off to +x. `top` recolours the sleeve.

export const PointingHand: React.FC<{look: Look; id: string; top?: string; topShade?: string}> = ({look, id, top, topShade}) => {
  const P = look.person;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}-sk`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={P.skin} />
          <stop offset="1" stopColor={P.skinShade} />
        </linearGradient>
      </defs>
      <path d="M300 -46 L700 -70 L700 120 L300 92 Z" fill={top ?? P.top} />
      <path d="M300 -46 L320 92" stroke={topShade ?? P.topShade} strokeWidth={14} />
      <path d="M180 -40 C230 -50 290 -48 320 -40 L322 84 C290 92 230 92 180 80 Z" fill={`url(#${id}-sk)`} />
      {/* three curled fingers under the knuckles */}
      {[0, 1, 2].map((i) => (
        <rect key={i} x={110 + i * 6} y={10 + i * 30} width={110} height={34} rx={17} fill={`url(#${id}-sk)`} stroke={P.skinShade} strokeWidth={2} strokeOpacity={0.5} />
      ))}
      {/* the fist, the knuckle and the extended index finger */}
      <path d="M120 -44 C150 -60 200 -56 230 -40 L230 20 C190 30 140 26 112 16 Z" fill={`url(#${id}-sk)`} />
      <path d="M130 -36 C90 -40 40 -36 10 -30 C-6 -26 -6 -4 10 0 C40 4 90 6 130 8 Z" fill={`url(#${id}-sk)`} />
      <path d="M8 -26 C2 -24 0 -6 8 -4 L26 -4 L26 -26 Z" fill="#F7D3C0" opacity={0.85} />
      <path d="M60 -32 q3 13 0 34 M100 -36 q4 15 0 40" fill="none" stroke={P.skinShade} strokeWidth={2.5} opacity={0.6} />
      {/* the thumb along the side */}
      <path d="M200 -30 C170 -36 140 -30 128 -22 C122 -14 132 -6 146 -8 C170 -12 190 -12 210 -10 Z" fill={P.skin} stroke={P.skinShade} strokeWidth={2} strokeOpacity={0.5} />
    </g>
  );
};
