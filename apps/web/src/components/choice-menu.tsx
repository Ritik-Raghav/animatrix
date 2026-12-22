import { ChevronDown, type LucideIcon } from "lucide-react";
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

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** Beside the label, in the trigger's name and the row. */
  hint?: string;
  /** Under the label. */
  detail: string;
  icon?: LucideIcon;
}

export const choiceTrigger =
  "h-8 gap-1.5 px-2 text-13 text-text-2 data-[state=open]:bg-panel-2 data-[state=open]:text-text pointer-coarse:h-11";

/**
 * One exclusive choice in a composer's option row (DESIGN.md section 8): the button shows the
 * current one, and the menu says what each means.
 */
export function ChoiceMenu<T extends string>({
  name,
  icon: Icon,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  /** What is being chosen: "Genre". */
  name: string;
  icon: LucideIcon;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  disabled?: boolean | undefined;
  className?: string;
}) {
  const current = options.find((o) => o.value === value) ?? options[0]!;
  const Shown = current.icon ?? Icon;
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled}>
        <Button
          variant="ghost"
          className={choiceTrigger}
          aria-label={`${name}: ${current.label}${current.hint ? `, ${current.hint}` : ""}`}
          icon={<Shown aria-hidden />}
        >
          {current.label}
          <ChevronDown aria-hidden className="text-text-2" />
        </Button>
      </MenuTrigger>
      <MenuContent className={cn("w-72", className)}>
        <MenuLabel>{name}</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
          {options.map(({ value: option, label, hint, detail, icon: OptionIcon }) => (
            <MenuRadioItem
              key={option}
              value={option}
              aria-label={hint ? `${label}, ${hint}` : label}
              className="items-start py-2"
            >
              {OptionIcon && (
                <OptionIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-text-2" />
              )}
              <span className="grid gap-0.5">
                <span className="font-medium">
                  {label} {hint && <span className="font-normal text-text-2">{hint}</span>}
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
