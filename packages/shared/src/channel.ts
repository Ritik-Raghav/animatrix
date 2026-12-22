import { z } from "zod";
import { scriptSettingsSchema } from "./script";

/*
 * The channel profile: what's true of every video a workspace makes, whatever its genre. It sits
 * in `Workspace.profile` beside the voice settings, and every writing and drawing step reads it.
 */

const blankable = (max: number) => z.string().trim().max(max).default("");

export const channelProfileSchema = z.object({
  /** Who the videos are for, in the creator's words. */
  audience: blankable(300),
  /** Rules every step follows: one sentence each. */
  houseRules: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  /** The last line of every description; empty leaves it out. */
  subscribeLine: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^\r\n<>]*$/, "Keep it to one line, without angle brackets.")
    .default(""),
  spellingVariant: scriptSettingsSchema.shape.spellingVariant,
  wordsPerMinute: scriptSettingsSchema.shape.wordsPerMinute,
  /** The full-length explainer's range, when it isn't 10 to 14 minutes. */
  minMinutes: scriptSettingsSchema.shape.minMinutes,
  maxMinutes: scriptSettingsSchema.shape.maxMinutes,
});
export type ChannelProfile = z.infer<typeof channelProfileSchema>;

/** Reads the profile field by field, so one bad value never hides the rest. */
export function channelProfile(profile: unknown): ChannelProfile {
  const raw = z.record(z.string(), z.unknown()).safeParse(profile).data ?? {};
  const fields = Object.entries(channelProfileSchema.shape).flatMap(([key, schema]) => {
    const value = schema.safeParse(raw[key]);
    return value.success && value.data !== undefined ? [[key, value.data] as const] : [];
  });
  return channelProfileSchema.parse(Object.fromEntries(fields));
}

/** What Settings saves. `null` clears the length range. */
export const updateChannelBodySchema = z
  .object({
    audience: channelProfileSchema.shape.audience.unwrap(),
    houseRules: channelProfileSchema.shape.houseRules.unwrap(),
    subscribeLine: channelProfileSchema.shape.subscribeLine.unwrap(),
    spellingVariant: z.enum(["british", "american"]),
    wordsPerMinute: z.number().int().min(60, "Use 60 to 300 words a minute.").max(300, "Use 60 to 300 words a minute."), // prettier-ignore
    minMinutes: z.number().min(1).max(60).nullable(),
    maxMinutes: z.number().min(1).max(60).nullable(),
  })
  .partial()
  .refine(
    (b) => !b.minMinutes || !b.maxMinutes || b.maxMinutes >= b.minMinutes,
    { message: "The longest length must be at least the shortest.", path: ["maxMinutes"] }, // prettier-ignore
  );
export type UpdateChannelBody = z.input<typeof updateChannelBodySchema>;
