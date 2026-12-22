import type { Tone } from "@animatrix/shared";

/*
 * A tone is a mood laid over any genre. It changes the words, the light and the sound, never the
 * facts, the structure or the voice: the narration is always read naturally and evenly, and the
 * studio's picture rules (no heavy glow on type, no whole-frame dims or flashes) always hold.
 * `curious` is how the studio already writes, so it adds nothing.
 */
export interface TonePack {
  writing: string;
  picture: string;
  sound: string;
}

export const TONE_PACKS: Record<Tone, TonePack | null> = {
  curious: null,
  documentary: {
    writing:
      "Tone: documentary. Measured, observant and exact. Short declarative sentences and long looks. Let a well-chosen fact carry the weight instead of an adjective. Dry understatement in place of jokes.",
    picture:
      "Documentary: composed, naturalistic frames, soft directional light, true scale, muted colour with one honest accent. Slow, motivated camera moves that let the viewer look.",
    sound:
      "Documentary: a sparse score (solo cello, low piano, a held pad) with real room tone and location sound carrying the scenes.",
  },
  calm: {
    writing:
      "Tone: calm. Gentle and unhurried in thought, not in pace: one idea at a time, simple words, no alarm and no urgency. Surprises arrive quietly. The humour is soft.",
    picture:
      "Calm: open compositions with room to breathe, low contrast, warm or cool pastels, slow drifting movement with long easing. Nothing snaps or shakes.",
    sound: "Calm: warm pads, felt piano, soft natural ambience. No hits, no risers.",
  },
  funny: {
    writing:
      "Tone: funny. Deadpan: say the absurd true thing plainly and let it land. Two or three light moments a minute, from exact detail, escalation and unexpected comparisons. Never explain a joke, never use puns as filler, and never laugh at the viewer or at people who suffered. The explanation still comes first.",
    picture:
      "Funny: clear staging where the joke is in the picture, exact timing, characters who react a beat late, props with too much dignity. Squash and stretch where the subject allows it. Never a comedy font.",
    sound:
      "Funny: a light, precise score (pizzicato, brushed drums, a wry bassoon) that stops dead for a punchline. Small, dry effects. No cartoon sounds and no laugh track.",
  },
  epic: {
    writing:
      "Tone: epic. Big scale and rising stakes, built from true size and true consequence. Longer builds that pay off, and one line in each act the viewer would repeat. Never inflate: the scale has to be real.",
    picture:
      "Epic: extreme changes of scale, tiny figures against huge forms, strong silhouettes, layered depth, long camera moves that reveal how big it is.",
    sound:
      "Epic: a score that starts small and earns its size (low strings, distant percussion, a slow climb to one real peak), with deep, controlled weight under the reveals.",
  },
  horror: {
    writing:
      "Tone: horror. Build dread out of true details: the ordinary thing that is slightly wrong, the sound in another room, the number that keeps climbing. Withhold, then reveal. Short sentences before a turn, and gallows humour, very dry. The monster is the subject itself (a bill, a bug, a habit), never gore, cruelty or real victims. Every claim stays true: the horror is in how it is told, never in what is made up, and the ending lets the viewer out of the house.",
    picture:
      "Horror, told with light and patience: deep shadow, one weak practical light in the scene, long corridors and half-open doors, silhouettes, slow pushes, and something at the edge of frame that moves a beat late. Desaturated colour with one sickly accent. The subject stays readable at all times. No gore, no jump-cut flashes, no strobing, no whole-frame flicker or dimming.",
    sound:
      "Horror: low drones, room tone, creaks, distant machinery and one detuned instrument, with near silence before each reveal. Never a screamer, and never a jump-scare hit louder than the narration.",
  },
};
