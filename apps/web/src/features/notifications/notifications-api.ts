import {
  NOTIFICATION_LIST_LIMIT,
  notificationListSchema,
  unreadCountSchema,
  type NotificationList,
  type NotificationView,
} from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "@/lib/api";

const W = "/api/v1/workspaces/current";

export const notificationsQuery = queryOptions({
  queryKey: ["notifications"],
  queryFn: ({ signal }) => apiGet(`${W}/notifications`, notificationListSchema, { signal }),
});

/** Puts a notification that just arrived at the top of the bell without a refetch. */
export function addNotification(client: QueryClient, n: NotificationView): void {
  client.setQueryData<NotificationList>(notificationsQuery.queryKey, (list) => {
    if (!list || list.notifications.some((x) => x.id === n.id)) return list;
    return {
      notifications: [n, ...list.notifications].slice(0, NOTIFICATION_LIST_LIMIT),
      unread: list.unread + (n.read ? 0 : 1),
    };
  });
}

/** Marks some notifications read (or all, without ids). The bell updates at once. */
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      apiSend("POST", `${W}/notifications/read`, unreadCountSchema, ids ? { ids } : {}),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: notificationsQuery.queryKey });
      const before = client.getQueryData<NotificationList>(notificationsQuery.queryKey);
      client.setQueryData<NotificationList>(notificationsQuery.queryKey, (list) => {
        if (!list) return list;
        const hit = (n: NotificationView) => !ids || ids.includes(n.id);
        const marked = list.notifications.filter((n) => !n.read && hit(n)).length;
        return {
          notifications: list.notifications.map((n) => (hit(n) ? { ...n, read: true } : n)),
          unread: ids ? Math.max(0, list.unread - marked) : 0,
        };
      });
      return { before };
    },
    onError: (_err, _ids, context) => {
      if (context?.before) client.setQueryData(notificationsQuery.queryKey, context.before);
    },
    onSuccess: ({ unread }) => {
      client.setQueryData<NotificationList>(notificationsQuery.queryKey, (list) =>
        list ? { ...list, unread } : list,
      );
    },
  });
}

/** Where a notification leads: the step's review, the animation or the speech. */
export type NotificationTarget =
  | { to: "/projects/$projectId"; params: { projectId: string }; search: { step?: NonNullable<NotificationView["step"]> } } // prettier-ignore
  | { to: "/animation/$clipId"; params: { clipId: string } }
  | { to: "/speech/$speechId"; params: { speechId: string } };

export function targetOf(n: NotificationView): NotificationTarget | null {
  if (n.projectId)
    return {
      to: "/projects/$projectId",
      params: { projectId: n.projectId },
      search: n.step ? { step: n.step } : {},
    };
  if (n.clipId) return { to: "/animation/$clipId", params: { clipId: n.clipId } };
  if (n.speechId) return { to: "/speech/$speechId", params: { speechId: n.speechId } };
  return null;
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "Just now", "12 min", "3 h", "Yesterday 14:05", "4 Dec": short enough for one line. */
export function formatWhen(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const mins = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min`;
  if (mins < 12 * 60) return `${Math.floor(mins / 60)} h`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days === 0) return TIME.format(at);
  if (days === 1) return `Yesterday ${TIME.format(at)}`;
  return DAY.format(at);
}
