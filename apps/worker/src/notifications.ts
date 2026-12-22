import type { Database } from "@animatrix/db";
import {
  describeNotification,
  notificationPayloadSchema,
  type NotificationKind,
  type NotificationPayload,
  type NotificationView,
  type StudioEvent,
} from "@animatrix/shared";
import type { Logger } from "pino";
import type { Publish } from "./events";

/** Which notification an event stands for, if any. Progress ticks and user actions never do. */
export function notificationKind(event: StudioEvent): NotificationKind | null {
  if (event.progress !== undefined || !event.jobId) return null;
  if (event.type === "step" && event.step && event.projectId) {
    if (event.state === "awaiting_review") return event.step === "render" ? "render" : "checkpoint";
    if (event.state === "failed") return "failed";
    return null;
  }
  if ((event.type === "clip" && event.clipId) || (event.type === "speech" && event.speechId)) {
    if (event.state === "succeeded") return "finished";
    if (event.state === "failed") return "failed";
  }
  return null;
}

const failureMessage = (error: unknown) =>
  error && typeof error === "object" && "message" in error && typeof error.message === "string"
    ? error.message.slice(0, 300)
    : null;

async function payloadFor(
  db: Database,
  kind: NotificationKind,
  event: StudioEvent,
): Promise<NotificationPayload | null> {
  const job = await db.job.findUnique({ where: { id: event.jobId! }, select: { error: true } });
  const detail = kind === "failed" ? failureMessage(job?.error) : null;
  if (event.type === "step") {
    const project = await db.project.findUnique({
      where: { id: event.projectId! },
      select: { title: true, deletedAt: true },
    });
    if (!project || project.deletedAt) return null;
    return notificationPayloadSchema.parse({
      title: describeNotification({ kind: kind as "checkpoint", step: event.step! }),
      subject: project.title,
      detail,
      projectId: event.projectId,
      step: event.step,
    });
  }
  const item = event.type === "clip" ? "clip" : "speech";
  const row =
    item === "clip"
      ? await db.clip.findUnique({ where: { id: event.clipId! }, select: { title: true, deletedAt: true } }) // prettier-ignore
      : await db.speech.findUnique({ where: { id: event.speechId! }, select: { title: true, deletedAt: true } }); // prettier-ignore
  if (!row || row.deletedAt) return null;
  return notificationPayloadSchema.parse({
    title: describeNotification({ kind: kind as "finished", item }),
    subject: row.title,
    detail,
    ...(item === "clip" ? { clipId: event.clipId } : { speechId: event.speechId }),
  });
}

/**
 * Wraps the event publisher so a job's outcome also becomes a notification (F25): the event
 * goes out first, then the notification is stored once per kind and job (a replayed or repeated
 * event finds the same `dedupeKey` and adds nothing) and announced with its own event.
 * A notification that can't be written never fails the job.
 */
export function notifyingPublisher(db: Database, publish: Publish, logger?: Logger): Publish {
  return async (workspaceId, event) => {
    await publish(workspaceId, event);
    const kind = notificationKind(event);
    if (!kind) return;
    try {
      const payload = await payloadFor(db, kind, event);
      if (!payload) return;
      const dedupeKey = `${kind}:${event.jobId}`;
      const created = await db.notification.createManyAndReturn({
        data: [{ workspaceId, type: kind, payload, dedupeKey }],
        skipDuplicates: true,
        select: { id: true, createdAt: true },
      });
      const row = created[0];
      if (!row) return;
      const notification: NotificationView = {
        ...payload,
        id: row.id,
        kind,
        createdAt: row.createdAt.toISOString(),
        read: false,
      };
      await publish(workspaceId, { type: "notification", notification });
    } catch (err) {
      logger?.warn({ err, jobId: event.jobId }, "notification not saved");
    }
  };
}
