import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge must know the design tokens (DESIGN.md), or it treats `text-on-blue` (a colour)
 * and `text-14` (a size) as the same kind of class and silently drops one of them.
 */
const twMerge = extendTailwindMerge<"type-role">({
  extend: {
    theme: {
      color: [
        "bg",
        "panel",
        "panel-2",
        "well",
        "stage",
        "rule",
        "rule-strong",
        "text",
        "text-2",
        "text-3",
        "blue",
        "on-blue",
        "red",
        "green",
        "amber",
        "blue-wash",
        "red-wash",
        "green-wash",
        "amber-wash",
        "scrim",
        "frame-edge",
        "frame-badge",
        "frame-badge-text",
      ],
      text: ["11", "12", "13", "14", "16", "18", "21", "24", "36", "48", "60", "72"],
      radius: ["chip", "control", "float", "mark"],
      shadow: ["float"],
    },
    classGroups: {
      "type-role": [{ type: ["display", "title", "heading", "label", "meta", "micro"] }],
    },
  },
});

/** Joins class names and resolves Tailwind conflicts (`px-2 px-4` → `px-4`). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
