import { ChevronDown, LayoutTemplate, RectangleHorizontal, RectangleVertical } from "lucide-react";
import { Frame } from "@/components/frame";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { TemplateSvg } from "../artwork/artwork";
import type { SceneTemplate, VideoFormat } from "../types";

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

/** Attach one scene template to the draft, or none. Each option shows the template as a rough. */
export function TemplateMenu({
  templates,
  value,
  onChange,
  disabled,
}: {
  templates: SceneTemplate[];
  value: SceneTemplate | null;
  onChange: (value: SceneTemplate | null) => void;
  disabled?: boolean;
}) {
  if (!templates.length && !value) return null;
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled}>
        <Button
          variant="ghost"
          className={cn(trigger, "min-w-0", value && "text-text")}
          aria-label={value ? `Scene template: ${value.name}` : "Scene template: none"}
          icon={<LayoutTemplate aria-hidden className={cn(value && "text-blue")} />}
        >
          <span className={cn("truncate", !value && "max-sm:sr-only")}>
            {value ? value.name : "Template"}
          </span>
          <ChevronDown aria-hidden className="text-text-2" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-80">
        <MenuLabel>Scene template, used by the animation step</MenuLabel>
        <MenuRadioGroup
          value={value?.id ?? ""}
          onValueChange={(id) => onChange(templates.find((t) => t.id === id) ?? null)}
        >
          <MenuRadioItem value="">No template</MenuRadioItem>
          {templates.map((t) => (
            <MenuRadioItem key={t.id} value={t.id} className="py-1.5">
              <Frame className="w-16 shrink-0">
                <TemplateSvg template={t.id} />
              </Frame>
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium">{t.name}</span>
                <span className="text-12 text-text-2">{t.description}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
