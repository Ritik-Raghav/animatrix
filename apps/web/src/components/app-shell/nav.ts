import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AudioLines,
  Clapperboard,
  Cpu,
  Film,
  HardDrive,
  House,
  Library,
  ListOrdered,
  Palette,
  Settings,
} from "lucide-react";

export interface NavItem {
  to:
    | "/"
    | "/projects"
    | "/animation"
    | "/speech"
    | "/queue"
    | "/assets"
    | "/jobs"
    | "/providers"
    | "/brand"
    | "/storage"
    | "/settings";
  label: string;
  icon: LucideIcon;
  /** Extra words the command palette matches on. */
  keywords?: string[];
}

/** Two groups: making videos, then setting the studio up. A divider separates them; no labels. */
export const NAV_GROUPS: NavItem[][] = [
  [
    { to: "/", label: "Home", icon: House, keywords: ["dashboard", "start", "overview"] },
    { to: "/projects", label: "Projects", icon: Clapperboard, keywords: ["videos"] },
    {
      to: "/animation",
      label: "Animation",
      icon: Film,
      keywords: ["animate", "remotion", "clip", "generate", "render"],
    },
    {
      to: "/speech",
      label: "Text to speech",
      icon: AudioLines,
      keywords: ["tts", "voice", "narration", "read aloud", "audio"],
    },
    { to: "/queue", label: "Topic queue", icon: ListOrdered, keywords: ["ideas", "pitches"] },
    {
      to: "/assets",
      label: "Library",
      icon: Library,
      keywords: ["assets", "files", "music", "sound"],
    },
    { to: "/jobs", label: "Jobs", icon: Activity, keywords: ["renders", "workers", "progress"] },
  ],
  [
    {
      to: "/providers",
      label: "AI providers",
      icon: Cpu,
      keywords: ["models", "llm", "tts", "keys"],
    },
    { to: "/brand", label: "Brand kit", icon: Palette, keywords: ["logo", "colours", "fonts"] },
    {
      to: "/storage",
      label: "Storage",
      icon: HardDrive,
      keywords: ["disk", "space", "files", "delete", "clean up"],
    },
    { to: "/settings", label: "Settings", icon: Settings, keywords: ["theme", "preferences"] },
  ],
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flat();
