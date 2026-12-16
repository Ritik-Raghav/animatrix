// The channel's human character rig (shared by every video). Side view facing right, or seated seen from behind.
//
//   <Human x y s t pose={{mode: 'run', amount: 1}} look={LOOKS.youngEinstein} id="..." />
//
// Design: natural proportions (about 190 px tall at s = 1), tapered limbs with a seamless outline, a key light from the
// upper right (highlights) and a cool rim light on the far edge, shaded far limbs for depth, a face profile, hair, clothes.
// Motion: walk and run cycles built from real gait mechanics (stance, push-off, knee drive in swing, opposite arm swing,
// two body bobs per stride, forward lean), blended smoothly with a standing pose (breathing, weight shift).
// The lowest foot is planted on y = 0 every frame, so feet never float or sink.
import React from 'react';

export type Look = {
  skin: string; skinShade: string;
  hair: string; hairStyle: 'mop' | 'short' | 'bald';
  top: string; topShade: string; collar: string;
  bottom: string; bottomShade: string;
  shoe: string;
  rim: string; // rim-light colour (scene light)
  beard?: boolean;
};

export const LOOKS: Record<string, Look> = {
  // a sixteen-year-old in an 1890s jacket and stiff collar, with a thick mop of dark wavy hair
  youngEinstein: {
    skin: '#E2AE8A', skinShade: '#B97F5F', hair: '#24170F', hairStyle: 'mop',
    top: '#34456E', topShade: '#232F4D', collar: '#EDE7DA', bottom: '#262F4A', bottomShade: '#191F33', shoe: '#17110D', rim: '#8DE9FB',
  },
  // a modern viewer in a hoodie
  viewer: {
    skin: '#D9A27E', skinShade: '#A9765A', hair: '#1C1410', hairStyle: 'short',
    top: '#2E3C63', topShade: '#1E2846', collar: '#2E3C63', bottom: '#20283F', bottomShade: '#151B2C', shoe: '#E8E6E1', rim: '#8DE9FB',
  },
  // a ship's crew member in a pale flight suit with cyan trim
  crew: {
    skin: '#C58C66', skinShade: '#94664A', hair: '#1B1310', hairStyle: 'short',
    top: '#C9D3E8', topShade: '#8E9AB3', collar: '#33D4F2', bottom: '#B7C2D8', bottomShade: '#7F8AA3', shoe: '#2A3550', rim: '#8DE9FB',
  },
  // a jogger in a bright running top and dark running tights
  jogger: {
    skin: '#B9805C', skinShade: '#8C5A3E', hair: '#16100C', hairStyle: 'short',
    top: '#F0923A', topShade: '#B8652A', collar: '#F0923A', bottom: '#1E2742', bottomShade: '#131A2E', shoe: '#F2F5FB', rim: '#8DE9FB',
  },
  // a train passenger in a coat
  passenger: {
    skin: '#C98E6A', skinShade: '#9A6748', hair: '#3A2A1E', hairStyle: 'short',
    top: '#6B3B4E', topShade: '#4A2836', collar: '#E9E4D8', bottom: '#2A2F45', bottomShade: '#1B1F30', shoe: '#1A1410', rim: '#8DE9FB',
  },
};

export type Pose = {
  mode: 'stand' | 'walk' | 'run' | 'sit';
  amount?: number; // 0..1 blend from standing into the gait
  phase?: number; // gait phase override (0..1); default comes from t
  cadence?: number; // strides per second (default: run 1.45, walk 0.95)
  lean?: number; // extra forward lean, degrees
  // optional arm overrides (degrees from straight down, + forward; elbow flexion +)
  nearArm?: {a: number; e: number};
  farArm?: {a: number; e: number};
};

type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const dirFromDown = (a: number): P => [Math.sin(rad(a)), Math.cos(rad(a))];
const add = (p: P, a: number, len: number): P => {
  const [dx, dy] = dirFromDown(a);
  return [p[0] + dx * len, p[1] + dy * len];
};
/** smooth periodic bump centred on c (phase units), width w */
const bump = (ph: number, c: number, w: number) => {
  let d = ((ph - c) % 1 + 1.5) % 1 - 0.5;
  return Math.exp(-(d * d) / (2 * w * w));
};

/** Joint angles for one leg and the opposite arm at gait phase ph. */
const gait = (mode: 'walk' | 'run', ph: number) => {
  const s = Math.sin(2 * Math.PI * ph);
  if (mode === 'run') {
    const thigh = 10 + 36 * s; // +46 at full knee drive, −26 at push-off
    const knee = 14 + 92 * bump(ph, 0.9, 0.12) + 34 * bump(ph, 0.22, 0.1) + 26 * bump(ph, 0.53, 0.07);
    const plantar = 30 * bump(ph, 0.74, 0.07);
    const arm = -46 * s; // pumps opposite to the same-side leg: hand from the hip (back) to chest height (front)
    const elbow = 74 + 22 * Math.max(0, s);
    return {thigh, knee, plantar, arm, elbow};
  }
  const thigh = 3 + 22 * s;
  const knee = 6 + 58 * bump(ph, 0.86, 0.09) + 14 * bump(ph, 0.4, 0.07);
  const plantar = 18 * bump(ph, 0.75, 0.06);
  const arm = -20 * s;
  const elbow = 18 + 6 * s;
  return {thigh, knee, plantar, arm, elbow};
};

/** A tapered limb segment drawn as a polygon + round ends (seamless when filled). */
const Seg: React.FC<{a: P; b: P; r1: number; r2: number; fill: string}> = ({a, b, r1, r2, fill}) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const d = `M${a[0] + nx * r1} ${a[1] + ny * r1} L${b[0] + nx * r2} ${b[1] + ny * r2} L${b[0] - nx * r2} ${b[1] - ny * r2} L${a[0] - nx * r1} ${a[1] - ny * r1} Z`;
  return (
    <g fill={fill}>
      <path d={d} />
      <circle cx={a[0]} cy={a[1]} r={r1} />
      <circle cx={b[0]} cy={b[1]} r={r2} />
    </g>
  );
};

/** A shaded limb: dark outline, base colour, a highlight towards the key light, a rim line on the far edge. */
const Limb: React.FC<{pts: P[]; r: number[]; base: string; shade: string; rim: string; light?: P}> = ({pts, r, base, shade, rim, light = [0.55, -0.83]}) => {
  const segs = pts.slice(0, -1).map((p, i) => ({a: p, b: pts[i + 1], r1: r[i], r2: r[i + 1]}));
  return (
    <g>
      {segs.map((s, i) => <Seg key={`o${i}`} a={s.a} b={s.b} r1={s.r1 + 1.6} r2={s.r2 + 1.6} fill="#05070D" />)}
      {segs.map((s, i) => <Seg key={`b${i}`} a={s.a} b={s.b} r1={s.r1} r2={s.r2} fill={shade} />)}
      {segs.map((s, i) => {
        // highlight: a thinner copy pushed towards the light
        const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
        const L = Math.hypot(dx, dy) || 1;
        let nx = -dy / L, ny = dx / L;
        if (nx * light[0] + ny * light[1] < 0) { nx = -nx; ny = -ny; }
        const k1 = s.r1 * 0.28, k2 = s.r2 * 0.28;
        return <Seg key={`h${i}`} a={[s.a[0] + nx * k1, s.a[1] + ny * k1]} b={[s.b[0] + nx * k2, s.b[1] + ny * k2]} r1={s.r1 * 0.68} r2={s.r2 * 0.68} fill={base} />;
      })}
      {segs.map((s, i) => {
        // rim light on the edge away from the key light
        const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
        const L = Math.hypot(dx, dy) || 1;
        let nx = -dy / L, ny = dx / L;
        if (nx * light[0] + ny * light[1] > 0) { nx = -nx; ny = -ny; }
        return <line key={`r${i}`} x1={s.a[0] + nx * (s.r1 - 0.6)} y1={s.a[1] + ny * (s.r1 - 0.6)} x2={s.b[0] + nx * (s.r2 - 0.6)} y2={s.b[1] + ny * (s.r2 - 0.6)}
          stroke={rim} strokeWidth={1.3} strokeLinecap="round" opacity={0.75} />;
      })}
    </g>
  );
};

/** Head in profile facing right. Origin = top of the neck. */
const Head: React.FC<{look: Look; blink?: boolean}> = ({look, blink}) => {
  const face = 'M10 -27 Q14 -24 13.6 -19 L14.2 -17.2 Q18.6 -13.4 17.6 -11.6 Q15.8 -10.8 14.4 -10.6 L14.6 -9.2 Q13.8 -8.2 14.4 -7 Q14 -5.4 13 -5 L12.8 -2.6 Q10.6 0.4 6 0.6 L2 0 Q-2 -2 -3 -6 Z';
  const skull = 'M-12.5 -12 Q-13.5 -27 0 -30 Q11 -31 12.4 -22 L10 -27 Q12 -18 6 -6 L-3 -6 Q-12 -6 -12.5 -12 Z';
  return (
    <g>
      {/* outline, then skin */}
      <g stroke="#05070D" strokeWidth={3.2} strokeLinejoin="round" fill="#05070D">
        <path d={skull} /><path d={face} />
      </g>
      <path d={skull} fill={look.skinShade} />
      <path d={face} fill={look.skin} />
      <path d="M-1 -26 Q8 -29 11 -22 Q12 -14 8 -6 Q2 -10 0 -18 Z" fill={look.skin} />
      {/* ear */}
      <ellipse cx={-1.5} cy={-14} rx={3.2} ry={4.4} fill={look.skinShade} stroke="#05070D" strokeWidth={1} />
      <path d="M-1.5 -16.5 Q0.5 -14 -1.4 -11.6" fill="none" stroke="#7E4F38" strokeWidth={0.8} />
      {/* eye, brow, mouth */}
      {blink ? <line x1={9.4} y1={-17} x2={12} y2={-17} stroke="#1A0F0A" strokeWidth={1} /> : <ellipse cx={10.8} cy={-17.2} rx={1.1} ry={1.4} fill="#1A0F0A" />}
      <path d="M8.4 -20.4 Q11 -21.6 13.4 -20.2" fill="none" stroke={look.hair} strokeWidth={1.4} strokeLinecap="round" />
      <path d="M12.6 -8.4 L14 -8.2" stroke="#8A4E3C" strokeWidth={0.9} strokeLinecap="round" />
      {look.beard && <path d="M-3 -6 Q2 4 10 1.4 Q14.6 -1 14.4 -7 Q11 -4 6 -5 Q1 -6 -3 -6 Z" fill={look.hair} />}
      {/* hair */}
      {look.hairStyle === 'mop' && (
        <g>
          <path d="M-14.5 -9 Q-17 -24 -8 -31 Q2 -36.5 11 -31.5 Q16.5 -28 14.6 -22.8 Q11.5 -26.4 7.4 -25.2 Q8.6 -22 5.6 -21 Q3.6 -24.4 -0.4 -24 Q-3.2 -19 -2.6 -14 Q-6.2 -12.4 -7 -8.6 Q-10.6 -6.4 -14.5 -9 Z"
            fill={look.hair} stroke="#05070D" strokeWidth={1.2} />
          <path d="M-9 -27 Q-3 -32 5 -31" fill="none" stroke={look.rim} strokeWidth={1.1} opacity={0.45} />
          <path d="M-12 -20 Q-9 -24 -5 -24 M-11 -14 Q-8 -17 -4 -17" fill="none" stroke="#3A2618" strokeWidth={1} />
        </g>
      )}
      {look.hairStyle === 'short' && (
        <path d="M-13 -11 Q-15 -26 -4 -30.5 Q7 -33 12 -26 Q12.5 -24 10.6 -23.4 Q6 -26 1.6 -24.6 Q-1.6 -20 -2.4 -15 Q-6 -14 -8 -9 Q-11 -8 -13 -11 Z"
          fill={look.hair} stroke="#05070D" strokeWidth={1.2} />
      )}
    </g>
  );
};

/** Torso in profile facing right (jacket, collar, buttons). Origin = hip joint; drawn upright, the caller rotates. */
const Torso: React.FC<{look: Look; breathe: number}> = ({look, breathe}) => {
  const chest = 11.5 + breathe * 0.6;
  const body = `M-13 6 Q-15 -20 -13.5 -46 Q-12 -57 -2 -60 L6 -60 Q${chest} -56 ${chest + 0.5} -44 Q${chest + 1} -30 11 -16 Q11.5 -4 13 6 Q0 10 -13 6 Z`;
  return (
    <g>
      <path d={body} fill="#05070D" stroke="#05070D" strokeWidth={3.2} strokeLinejoin="round" />
      <path d={body} fill={look.topShade} />
      <path d={`M-4 4 Q-6 -24 -4 -50 Q2 -58 6 -59 Q${chest} -55 ${chest + 0.5} -44 Q${chest + 1} -30 11 -16 Q11.5 -4 12.5 5 Z`} fill={look.top} />
      {/* collar and lapel */}
      <path d="M1 -61 L9 -61 L8.6 -55 L4 -57 Z" fill={look.collar} />
      <path d="M8.6 -55 Q6 -44 9.6 -32" fill="none" stroke="#05070D" strokeWidth={1.2} opacity={0.6} />
      {[-38, -27, -16].map((y) => <circle key={y} cx={10.2} cy={y} r={1.3} fill="#0B1020" />)}
      {/* rim light down the back */}
      <path d="M-13 4 Q-15 -20 -13.4 -45 Q-12 -56 -3 -59.5" fill="none" stroke={look.rim} strokeWidth={1.4} opacity={0.7} />
    </g>
  );
};

export const Human: React.FC<{
  x: number; y: number; s?: number; t: number; id: string;
  pose?: Pose; look?: Look; shadow?: boolean; flip?: boolean;
  handProp?: React.ReactNode; // drawn in the near hand, pointing along the forearm (+x = forward along the forearm)
}> = ({x, y, s = 1, t, id, pose = {mode: 'stand'}, look = LOOKS.youngEinstein, shadow = true, flip = false, handProp}) => {
  const sit = pose.mode === 'sit';
  const amt = pose.mode === 'stand' || sit ? 0 : pose.amount ?? 1;
  const mode: 'walk' | 'run' = pose.mode === 'run' ? 'run' : 'walk';
  const cadence = pose.cadence ?? (mode === 'run' ? 1.45 : 0.95);
  const ph = pose.phase ?? (t * cadence) % 1;
  const near = gait(mode, ph), far = gait(mode, (ph + 0.5) % 1);
  const L = (a: number, b: number) => a + (b - a) * amt;
  const breathe = Math.sin(t * 2.1);

  // standing pose: weight shifted slightly, arms relaxed, a tiny sway
  const sway = Math.sin(t * 0.9) * 1.2 * (1 - amt);
  const lean = (sit ? -6 : L(1 + sway * 0.4, mode === 'run' ? 11 : 3)) + (pose.lean ?? 0);
  // seated: thighs forward and level, shins straight down, torso slightly reclined
  const thighN = sit ? 88 : L(4, near.thigh), thighF = sit ? 84 : L(-3, far.thigh);
  const kneeN = sit ? 88 : L(4, near.knee), kneeF = sit ? 80 : L(2, far.knee);
  const plantN = L(0, near.plantar), plantF = L(0, far.plantar);
  // arms swing opposite to the same-side leg: the near arm follows the far leg
  const armN = pose.nearArm ?? {a: L(5 + breathe, far.arm + 6), e: L(10, far.elbow)};
  const armF = pose.farArm ?? {a: L(-4 - breathe, near.arm + 6), e: L(12, near.elbow)};

  const THIGH = 46, SHIN = 45, FOOT = 23, TORSO = 60, UPPER = 32, FORE = 29;
  const hip: P = [0, 0];
  const leg = (thigh: number, knee: number, plant: number) => {
    const k = add(hip, thigh, THIGH);
    const shin = thigh - knee;
    const an = add(k, shin, SHIN);
    const footA = shin + 90 - plant;
    const heel = add(an, footA + 180, 6);
    const toe = add(an, footA, FOOT - 6);
    return {k, an, heel, toe, footA};
  };
  const lN = leg(thighN, kneeN, plantN), lF = leg(thighF, kneeF, plantF);
  // plant the lowest point of either foot on the ground (+ the bob from the leg geometry)
  const low = Math.max(lN.heel[1], lN.toe[1], lF.heel[1], lF.toe[1]) + 3.5;
  const sh: P = add(hip, 180 - lean, TORSO); // shoulder: up from the hip, leaned forward
  const neck: P = add(sh, 180 - lean * 0.6, 7);
  const arm = (a: {a: number; e: number}) => {
    const el = add(sh, a.a, UPPER);
    const wr = add(el, a.a + a.e, FORE);
    const hand = add(wr, a.a + a.e, 5);
    return {el, wr, hand};
  };
  const aN = arm(armN), aF = arm(armF);
  const blink = ((t + 1.9) % 3.7) < 0.12;

  const shoe = (l: ReturnType<typeof leg>, col: string) => {
    const sole = add(l.toe, l.footA + 90, 0);
    return (
      <g>
        <Seg a={l.heel} b={l.toe} r1={5.6} r2={4.6} fill="#05070D" />
        <Seg a={l.heel} b={l.toe} r1={4.2} r2={3.4} fill={col} />
        <line x1={l.heel[0]} y1={l.heel[1] + 3} x2={sole[0]} y2={sole[1] + 3} stroke="#3B3530" strokeWidth={1.2} opacity={0.6} />
      </g>
    );
  };

  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s}) translate(0 ${-low})`}>
      {shadow && <ellipse cx={(lN.an[0] + lF.an[0]) / 2} cy={low} rx={30} ry={5} fill="#000" opacity={0.35} />}
      {/* far side: arm and leg, in shade */}
      <Limb pts={[sh, aF.el, aF.wr]} r={[6.2, 5.2, 4.4]} base={look.topShade} shade="#151C30" rim={look.rim} />
      <Seg a={aF.wr} b={aF.hand} r1={3.6} r2={3.8} fill={look.skinShade} />
      <Limb pts={[hip, lF.k, lF.an]} r={[8.6, 6.6, 4.6]} base={look.bottomShade} shade="#0E1220" rim={look.rim} />
      {shoe(lF, '#0E0B09')}
      {/* torso and neck */}
      <Seg a={sh} b={neck} r1={4.6} r2={4.4} fill={look.skinShade} />
      <g transform={`rotate(${lean} 0 0)`}><Torso look={look} breathe={breathe * (1 - amt)} /></g>
      {/* near side: leg, then head, then the near arm on top */}
      <Limb pts={[hip, lN.k, lN.an]} r={[9, 7, 4.8]} base={look.bottom} shade={look.bottomShade} rim={look.rim} />
      {shoe(lN, look.shoe)}
      <g transform={`translate(${neck[0]} ${neck[1]}) rotate(${lean * 0.35})`}><Head look={look} blink={blink} /></g>
      <Limb pts={[sh, aN.el, aN.wr]} r={[6.4, 5.4, 4.6]} base={look.top} shade={look.topShade} rim={look.rim} />
      {handProp && <g transform={`translate(${aN.hand[0]} ${aN.hand[1]}) rotate(${90 - (armN.a + armN.e)})`}>{handProp}</g>}
      <Seg a={aN.wr} b={aN.hand} r1={3.8} r2={4} fill={look.skin} />
    </g>
  );
};

/** Where the near hand is (for props held in it), in the caller's coordinates. */
export const nearHand = (x: number, y: number, s: number, armA: number, armE: number, lean: number, low: number): P => {
  const sh = add([0, 0], 180 - lean, 60);
  const el = add(sh, armA, 32);
  const wr = add(el, armA + armE, 29);
  const h = add(wr, armA + armE, 6);
  return [x + h[0] * s, y + (h[1] - low) * s];
};

/**
 * A person seated on a sofa, seen from behind (the viewer at the window). (x, y) = middle of the seat back's top edge.
 * Cool rim light from the window above, warm light from a lamp on the right. breathe: slow shoulder rise.
 */
export const SeatedBack: React.FC<{x: number; y: number; s?: number; t: number; look?: Look; warm?: number; id: string}> = ({x, y, s = 1, t, look = LOOKS.viewer, warm = 0, id}) => {
  const b = Math.sin(t * 1.6) * 1.2;
  const tilt = Math.sin(t * 0.35) * 1.5;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <defs>
        <radialGradient id={`${id}-back`} cx="0.5" cy="0.2" r="0.9">
          <stop offset="0" stopColor={look.top} />
          <stop offset="1" stopColor={look.topShade} />
        </radialGradient>
        <linearGradient id={`${id}-warm`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#FFB238" stopOpacity={0.28 * warm} />
          <stop offset="0.22" stopColor="#FFB238" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* shoulders and upper back (a hoodie), rising a touch with each breath */}
      <path d={`M-98 120 Q-100 ${40 - b} -74 ${14 - b} Q-46 ${-2 - b} -18 ${-6 - b} L18 ${-6 - b} Q46 ${-2 - b} 74 ${14 - b} Q100 ${40 - b} 98 120 Z`} fill="#05070D" />
      <path d={`M-95 120 Q-97 ${41 - b} -72 ${16 - b} Q-45 ${1 - b} -17 ${-3 - b} L17 ${-3 - b} Q45 ${1 - b} 72 ${16 - b} Q97 ${41 - b} 95 120 Z`} fill={`url(#${id}-back)`} />
      <path d={`M-95 120 Q-97 ${41 - b} -72 ${16 - b} Q-45 ${1 - b} -17 ${-3 - b} L17 ${-3 - b} Q45 ${1 - b} 72 ${16 - b} Q97 ${41 - b} 95 120 Z`} fill={`url(#${id}-warm)`} />
      {/* hood folds and seam */}
      <path d={`M-26 ${2 - b} Q0 ${22 - b} 26 ${2 - b}`} fill="none" stroke="#0A1020" strokeWidth={2.4} opacity={0.55} />
      <path d={`M-60 ${60 - b} Q-40 ${50 - b} -30 ${70 - b} M58 ${58 - b} Q40 ${50 - b} 32 ${72 - b}`} fill="none" stroke="#0A1020" strokeWidth={2} opacity={0.4} />
      <path d={`M-72 ${16 - b} Q-45 ${1 - b} -17 ${-3 - b}`} fill="none" stroke={look.rim} strokeWidth={2} opacity={0.55} />
      <path d={`M17 ${-3 - b} Q45 ${1 - b} 72 ${16 - b}`} fill="none" stroke={look.rim} strokeWidth={2} opacity={0.55} />
      {/* neck and head, turned very slightly */}
      <g transform={`rotate(${tilt} 0 ${-20 - b})`}>
        <rect x={-14} y={-34 - b} width={28} height={34} rx={8} fill={look.skinShade} />
        <ellipse cx={0} cy={-74 - b} rx={40} ry={46} fill="#05070D" />
        <ellipse cx={-38} cy={-68 - b} rx={5} ry={9} fill={look.skinShade} stroke="#05070D" strokeWidth={1.6} />
        <ellipse cx={38} cy={-68 - b} rx={5} ry={9} fill={look.skinShade} stroke="#05070D" strokeWidth={1.6} />
        <ellipse cx={39} cy={-68 - b} rx={3} ry={6.5} fill="#FFB238" opacity={0.3 * warm} />
        <ellipse cx={0} cy={-76 - b} rx={38} ry={44} fill={look.hair} />
        {/* hair texture and the cool rim from the window */}
        {[-24, -12, 0, 12, 24].map((dx, i) => (
          <path key={i} d={`M${dx} ${-118 - b} Q${dx * 1.2 + 3} ${-90 - b} ${dx * 1.1} ${-50 - b}`} fill="none" stroke="#2C2118" strokeWidth={2} opacity={0.6} />
        ))}
        <path d={`M-34 ${-96 - b} A38 44 0 0 1 34 ${-96 - b}`} fill="none" stroke={look.rim} strokeWidth={2.6} opacity={0.7} />
        <path d={`M36 ${-86 - b} A38 44 0 0 1 30 ${-46 - b}`} fill="none" stroke="#FFB238" strokeWidth={2.4} opacity={0.6 * warm} />
      </g>
    </g>
  );
};
