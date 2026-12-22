import type { Database } from "@animatrix/db";
import {
  markNotificationsReadSchema,
  NOTIFICATION_KINDS,
  NOTIFICATION_LIST_LIMIT,
  notificationPayloadSchema,
  type NotificationList,
  type NotificationView,
} from "@animatrix/shared";
import { Router, type Request } from "express";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";

export interface NotificationRouteDeps {
  db: Database;
}

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

const KINDS = new Set<string>(NOTIFICATION_KINDS);

/**
 * The bell (F25): the workspace's latest notifications, newest first, and marking them read.
 * The worker writes them when a job ends (`apps/worker/src/notifications.ts`).
 */
export function notificationsRouter({ db }: NotificationRouteDeps): Router {
  const router = Router();

  const unreadCount = (workspaceId: string) =>
    db.notification.count({ where: { workspaceId, readAt: null } });

  router.get("/workspaces/:workspaceId/notifications", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const [rows, unread] = await Promise.all([
      db.notification.findMany({
        where: { workspaceId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: NOTIFICATION_LIST_LIMIT,
      }),
      unreadCount(workspaceId),
    ]);
    const notifications = rows.flatMap((row): NotificationView[] => {
      const payload = notificationPayloadSchema.safeParse(row.payload);
      if (!payload.success || !KINDS.has(row.type)) return [];
      return [
        {
          ...payload.data,
          id: row.id,
          kind: row.type as NotificationView["kind"],
          createdAt: row.createdAt.toISOString(),
          read: row.readAt !== null,
        },
      ];
    });
    const body: NotificationList = { notifications, unread };
    res.set("Cache-Control", "no-store").json(body);
  });

  router.post("/workspaces/:workspaceId/notifications/read", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { ids } = markNotificationsReadSchema.parse(req.body ?? {});
    await db.notification.updateMany({
      where: { workspaceId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    res.json({ unread: await unreadCount(workspaceId) });
  });

  return router;
}
