import type { SceneTemplate } from "./types";

/** The scene templates a draft can be planned around (Home composer). */
export const SCENE_TEMPLATES: SceneTemplate[] = [
  {
    id: "zoom",
    name: "Powers-of-ten zoom",
    description: "Dive through scales, each level drawn inside its parent",
  },
  {
    id: "counter",
    name: "Live counter",
    description: "A number that counts on the word that names it",
  },
  { id: "globe", name: "Globe dive", description: "Spin to a place and push in" },
  {
    id: "walk",
    name: "Character walk",
    description: "The shared human rig, with weight and follow-through",
  },
  {
    id: "compare",
    name: "Side by side",
    description: "Two quantities grow until the difference lands",
  },
  { id: "diagram", name: "Diagram build", description: "Parts appear one cue at a time" },
];
