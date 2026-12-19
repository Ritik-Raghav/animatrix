import { z } from "zod";
import { pageQuerySchema } from "./projects";

/*
 * The Storage page: what Animatrix keeps in its data folder, by category and by item, and the
 * leftovers that can be cleaned up (folders whose project, animation or speech is gone, and the
 * files of sounds removed from the Library).
 */

export const DISK_CATEGORIES = [
  "projects",
  "animations",
  "speech",
  "library",
  "voice",
  "leftovers",
  "other",
] as const;
export type DiskCategory = (typeof DISK_CATEGORIES)[number];
export const DISK_CATEGORY_LABEL: Record<DiskCategory, string> = {
  projects: "Projects",
  animations: "Animations",
  speech: "Text to speech",
  library: "Library sounds",
  voice: "Local voice",
  leftovers: "Leftovers",
  other: "Other",
};

export const diskItemSchema = z.object({
  kind: z.enum(["project", "animation", "speech"]),
  id: z.uuid(),
  title: z.string(),
  /** The item's page in the studio. */
  href: z.string(),
  bytes: z.number().int().nonnegative(),
  /** A project's folders: voice, animation, sound and renders. */
  parts: z.array(z.object({ label: z.string(), bytes: z.number().int().nonnegative() })),
});
export type DiskItem = z.infer<typeof diskItemSchema>;

export const diskViewSchema = z.object({
  /** The data folder on this computer. */
  folder: z.string(),
  /** Free and total space on the disk that holds it, when the system says. */
  disk: z.object({ free: z.number().nullable(), size: z.number().nullable() }),
  used: z.number().int().nonnegative(),
  categories: z.array(z.object({ id: z.enum(DISK_CATEGORIES), bytes: z.number().int() })),
  leftovers: z.object({
    bytes: z.number().int().nonnegative(),
    /** Folders of projects, animations and speeches that no longer exist. */
    folders: z.number().int().nonnegative(),
    /** Files of sounds removed from the Library, and stray uploads. */
    files: z.number().int().nonnegative(),
  }),
  /** One page of items, largest first. */
  items: z.array(diskItemSchema),
  total: z.number().int().nonnegative(),
});
export type DiskView = z.infer<typeof diskViewSchema>;

export const diskQuerySchema = pageQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
