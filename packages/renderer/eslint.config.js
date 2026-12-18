import config from "@animatrix/config/eslint";

// kit, reference and template are video-studio's Remotion code, kept as written there.
export default [
  { ignores: ["kit/**", "reference/**", "template/**", "sound-kit/**", "sound-reference/**"] },
  ...config,
];
