import { z } from "zod";
import { STEP_KINDS, STEPS, type StepKind } from "./pipeline";

/**
 * Notifications (F25): what happened while the creator was elsewhere.
 * - `checkpoint`: a step is waiting for review.
 * - `render`: the render finished and is waiting for review.
 * - `finished`: a standalone animation or speech is ready.
 * - `failed`: a step, animation or speech job failed.
 */
export const NOTIFICATION_KINDS = ["checkpoint", "render", "finished", "failed"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** What a notification says and where it leads; stored as the row's payload. */
export const notificationPayloadSchema = z.object({
  title: z.string().max(160),
  /** The project, animation or speech it is about. */
  subject: z.string().max(200),
  /** The failure's message, for `failed`. */
  detail: z.string().max(300).nullable().default(null),
  projectId: z.uuid().nullable().default(null),
  step: z.enum(STEP_KINDS).nullable().default(null),
  clipId: z.uuid().nullable().default(null),
  speechId: z.uuid().nullable().default(null),
});
export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

export const notificationViewSchema = notificationPayloadSchema.extend({
  id: z.uuid(),
  kind: z.enum(NOTIFICATION_KINDS),
  createdAt: z.iso.datetime(),
  read: z.boolean(),
});
export type NotificationView = z.infer<typeof notificationViewSchema>;

export const notificationListSchema = z.object({
  notifications: z.array(notificationViewSchema),
  /** Unread notifications in the workspace, including ones past the list's end. */
  unread: z.number().int().nonnegative(),
});
export type NotificationList = z.infer<typeof notificationListSchema>;

/** Marks the given notifications read, or every one when `ids` is left out. */
export const markNotificationsReadSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100).optional(),
});

export const unreadCountSchema = z.object({ unread: z.number().int().nonnegative() });

/** How many notifications the bell lists; older ones stay in the database. */
export const NOTIFICATION_LIST_LIMIT = 30;

const stepLabel = (step: StepKind) => STEPS.find((s) => s.kind === step)?.label ?? step;

/** The words of a notification, from what happened. One place, so the bell and toasts agree. */
export function describeNotification(
  event:
    | { kind: "checkpoint" | "render"; step: StepKind }
    | { kind: "failed"; step: StepKind }
    | { kind: "finished" | "failed"; item: "clip" | "speech" },
): string {
  if ("step" in event) {
    if (event.kind === "render") return "Render finished";
    if (event.kind === "failed") return `${stepLabel(event.step)} failed`;
    return `${stepLabel(event.step)} ready for review`;
  }
  const name = event.item === "clip" ? "Animation" : "Speech";
  return event.kind === "failed" ? `${name} failed` : `${name} ready`;
}
