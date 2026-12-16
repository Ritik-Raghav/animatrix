// "You've Never Seen the Present" · two looks drawn from the same art (videos/never-seen-the-present/DESIGN.md).
// Every art component takes a Look and draws with its tokens; `glow` and `flat` switch the treatment.
import {Look as HumanLook, LOOKS} from '../../shared/Human';

export type Look = {
  name: 'neon' | 'flat';
  glow: boolean; // neon: glow filters on light sources, beams and signals
  flat: boolean; // flat: two-tone shading, soft drop shadows, sparkles
  // night sky / backdrop
  skyTop: string; skyMid: string; skyLow: string; horizon: string;
  hillFar: string; hillMid: string; hillNear: string;
  // interiors
  wallTop: string; wallLow: string; floor: string; furniture: string; furnitureLit: string; lamp: string;
  // the video's colour language
  real: string; realHot: string; seen: string; seenSoft: string; edit: string; editSoft: string;
  // neutrals
  ink: string; inkDim: string; inkFaint: string; panel: string; line: string;
  // anatomy
  sclera: string; scleraShade: string; iris: string; irisDark: string; lens: string; retina: string; nerve: string; brain: string; brainShade: string;
  // type
  display: string; counterFont: string; counterWeight: number;
  // characters
  person: HumanLook;
  shadow: string; // drop-shadow colour (flat look)
};

export const NEON: Look = {
  name: 'neon', glow: true, flat: false,
  skyTop: '#03050C', skyMid: '#07102A', skyLow: '#0E1D45', horizon: '#1D3A7A',
  hillFar: '#0B1531', hillMid: '#08102A', hillNear: '#050A1C',
  wallTop: '#060B18', wallLow: '#0B1328', floor: '#070C1C', furniture: '#0D1630', furnitureLit: '#1A2750', lamp: '#FFB238',
  real: '#FFB238', realHot: '#FFE2A6', seen: '#33D4F2', seenSoft: '#8DE9FB', edit: '#FF4F9E', editSoft: '#FF9CC8',
  ink: '#F2F5FB', inkDim: '#9AA7C4', inkFaint: '#5A688A', panel: '#04070F', line: '#2A3F70',
  sclera: '#C9D6F0', scleraShade: '#5C6E9A', iris: '#2FA6C9', irisDark: '#0D3B5A', lens: '#BFF3FF', retina: '#FF6A8E', nerve: '#FFB238', brain: '#1A2A5C', brainShade: '#0C1534',
  display: '"Red Hat Display", sans-serif', counterFont: '"JetBrains Mono", monospace', counterWeight: 700,
  person: LOOKS.viewer,
  shadow: '#000000',
};

export const FLAT: Look = {
  name: 'flat', glow: false, flat: true,
  skyTop: '#140F45', skyMid: '#2E2483', skyLow: '#6A3FA8', horizon: '#F46C8C',
  hillFar: '#4A3393', hillMid: '#33246F', hillNear: '#211852',
  wallTop: '#3A2D72', wallLow: '#4C3A86', floor: '#2A2160', furniture: '#5B3F8F', furnitureLit: '#8A5FB4', lamp: '#FFC46B',
  real: '#FFB547', realHot: '#FFE6A3', seen: '#5FE1E8', seenSoft: '#B5F6F8', edit: '#FF4FA3', editSoft: '#FFA8D2',
  ink: '#FFFFFF', inkDim: '#D9D2F2', inkFaint: '#A99CD6', panel: '#1E1650', line: '#6C5BB8',
  sclera: '#FFF4EC', scleraShade: '#E3C6C9', iris: '#3FC1D9', irisDark: '#1B5D8A', lens: '#E9FBFF', retina: '#FF6F91', nerve: '#FFC46B', brain: '#F59AB8', brainShade: '#D96C99',
  display: '"Red Hat Display", sans-serif', counterFont: '"Red Hat Display", sans-serif', counterWeight: 900,
  person: {
    skin: '#E9A27C', skinShade: '#C47A5A', hair: '#2A1A3A', hairStyle: 'short',
    top: '#4FB6C9', topShade: '#2E7F98', collar: '#4FB6C9', bottom: '#3A2C6E', bottomShade: '#271D4E', shoe: '#FFFFFF', rim: '#FFC46B',
  },
  shadow: '#120B3A',
};

export const LOOK_BY_NAME = {neon: NEON, flat: FLAT};
