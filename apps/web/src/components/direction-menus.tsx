import {
  GENRE_IDS,
  GENRES,
  LENGTH_IDS,
  TONE_IDS,
  TONES,
  videoSpec,
  type Genre,
  type Tone,
  type VideoFormat,
  type VideoLength,
} from "@animatrix/shared";
import { Drama, RectangleHorizontal, RectangleVertical, Shapes } from "lucide-react";
import { ChoiceMenu, type Choice } from "./choice-menu";

type Menu<T> = { value: T; onChange: (value: T) => void; disabled?: boolean | undefined };

const GENRE_CHOICES = GENRE_IDS.map((value) => ({
  value,
  label: GENRES[value].label,
  detail: GENRES[value].description,
}));
const TONE_CHOICES = TONE_IDS.map((value) => ({
  value,
  label: TONES[value].label,
  detail: TONES[value].description,
}));

/** What kind of video it is: how it's told, researched and checked. */
export const GenreMenu = (props: Menu<Genre>) => (
  <ChoiceMenu name="Genre" icon={Shapes} options={GENRE_CHOICES} {...props} />
);

/** The mood laid over any genre. */
export const ToneMenu = (props: Menu<Tone>) => (
  <ChoiceMenu name="Tone" icon={Drama} options={TONE_CHOICES} {...props} />
);

export type FormatChoice = { format: VideoFormat; length: VideoLength };

const FORMAT_CHOICES: Choice<VideoLength | "short">[] = [
  ...LENGTH_IDS.map((value) => {
    const spec = videoSpec({ format: "explainer", length: value });
    return {
      value,
      label: spec.label,
      hint: spec.lengthLabel,
      detail: "Landscape, 16:9",
      icon: RectangleHorizontal,
    };
  }),
  {
    value: "short",
    label: "Short",
    hint: "under 60 s",
    detail: "Vertical, 9:16",
    icon: RectangleVertical,
  },
];

/** The video's shape and length, as one choice. */
export function FormatMenu({ value, onChange, disabled }: Menu<FormatChoice>) {
  return (
    <ChoiceMenu
      name="Format"
      icon={RectangleHorizontal}
      options={FORMAT_CHOICES}
      value={value.format === "short" ? "short" : value.length}
      onChange={(next) =>
        onChange(
          next === "short"
            ? { format: "short", length: "full" }
            : { format: "explainer", length: next },
        )
      }
      disabled={disabled}
    />
  );
}
