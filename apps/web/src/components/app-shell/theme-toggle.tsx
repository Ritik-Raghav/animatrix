import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useTheme, type ThemePreference } from "@/providers/theme-context";

const NEXT: Record<ThemePreference, ThemePreference> = {
  system: "dark",
  dark: "light",
  light: "system",
};
const LABEL: Record<ThemePreference, string> = {
  system: "System theme",
  dark: "Graphite theme",
  light: "Paper theme",
};

export function ThemeToggle() {
  const { preference, setPreference } = useTheme();
  const Icon = preference === "system" ? Monitor : preference === "light" ? Sun : Moon;
  return (
    <Tooltip content={`${LABEL[preference]}. Click for ${LABEL[NEXT[preference]].toLowerCase()}`}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Theme: ${LABEL[preference]}. Switch to ${LABEL[NEXT[preference]]}`}
        onClick={() => setPreference(NEXT[preference])}
        icon={<Icon />}
      />
    </Tooltip>
  );
}
