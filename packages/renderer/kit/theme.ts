// The Numb Neuron · design system for the "neon space lab" look.
// Every scene is drawn in a 1920×1080 logical space (SVG viewBox) and rendered at 4K.

export const W = 1920;
export const H = 1080;

export const C = {
  // backgrounds
  bg0: '#04070F',
  bg1: '#0A1226', // brand navy
  bg2: '#13265A', // glow behind subjects
  grid: '#1B2C55',
  line: '#2A3F70',
  // brand
  cyan: '#33D4F2',
  cyanSoft: '#8DE9FB',
  cyanDeep: '#1689B0',
  amber: '#FFB238',
  amberHot: '#FFE2A6',
  // support (sparingly)
  magenta: '#FF4F9E',
  red: '#FF5A5F',
  green: '#5BE7A9',
  ink: '#F2F5FB',
  inkDim: '#9AA7C4',
  inkFaint: '#5A688A',
  // earth interior (cross-sections)
  crust: '#5A8FD0',
  mantleTop: '#B8431D',
  mantleDeep: '#E2682A',
  outerCore: '#F4A23A',
  innerCore: '#FFE9AE',
  ocean: '#0F3A66',
  land: '#1F4E86',
};

export const FONT = {
  display: '"Red Hat Display", sans-serif',
  mono: '"JetBrains Mono", monospace',
};

// Real Earth radii (km) used to draw cross-sections to scale.
export const EARTH = {
  R: 6371,
  cmb: 3480, // core–mantle boundary radius
  icb: 1221, // inner-core boundary radius
  crustDraw: 0.982, // crust drawn thicker than reality (35 km) so it's visible
};
