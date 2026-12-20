import { ChevronDown, RectangleHorizontal, RectangleVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import type { VideoFormat } from "../types";

const FORMATS = [
  {
    value: "explainer",
    label: "Explainer",
    description: "10–14 min",
    detail: "Landscape, 16:9",
    Icon: RectangleHorizontal,
  },
  {
    value: "short",
    label: "Short",
    description: "under 60 s",
    detail: "Vertical, 9:16",
    Icon: RectangleVertical,
  },
] as const;

const trigger =
  "h-8 gap-1.5 px-2 text-13 text-text-2 data-[state=open]:bg-panel-2 data-[state=open]:text-text pointer-coarse:h-11";

/** The video's format, shown as its name; the menu adds what each format produces. */
export function FormatMenu({
  value,
  onChange,
  disabled,
}: {
  value: VideoFormat;
  onChange: (value: VideoFormat) => void;
  disabled?: boolean;
}) {
  const current = FORMATS.find((f) => f.value === value) ?? FORMATS[0];
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled}>
        <Button
          variant="ghost"
          className={trigger}
          aria-label={`Format: ${current.label}, ${current.description}`}
          icon={<current.Icon aria-hidden />}
        >
          {current.label}
          <ChevronDown aria-hidden className="text-text-2" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-72">
        <MenuLabel>Format</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={(next) => onChange(next as VideoFormat)}>
          {FORMATS.map(({ value: option, label, description, detail, Icon }) => (
            <MenuRadioItem
              key={option}
              value={option}
              aria-label={`${label}, ${description}`}
              className="items-start py-2"
            >
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-text-2" />
              <span className="grid gap-0.5">
                <span className="font-medium">
                  {label} <span className="font-normal text-text-2">{description}</span>
                </span>
                <span className="text-12 text-text-2">{detail}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
