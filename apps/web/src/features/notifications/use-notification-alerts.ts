import type { NotificationView } from "@animatrix/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { addNotification, targetOf, useMarkRead } from "./notifications-api";
import { inQuietHours, readPrefs } from "./notification-prefs";

/** Events replayed after a reconnect are older than this; they update the bell silently. */
const FRESH_MS = 2 * 60_000;

export const desktopSupported = () => typeof window !== "undefined" && "Notification" in window;

/**
 * Turns a live notification into what the creator sees (F25): it always lands in the bell; if
 * its kind is switched on it pops up as a toast, and with desktop alerts on and Animatrix in a
 * background tab, as a system notification. Quiet hours hold desktop alerts (not toasts) and
 * send one summary when they end.
 */
export function useNotificationAlerts(): (n: NotificationView) => void {
  const client = useQueryClient();
  const router = useRouter();
  const { mutate: markRead } = useMarkRead();
  const seen = useRef(new Set<string>());
  const held = useRef<NotificationView[]>([]);

  const open = useCallback(
    (n: NotificationView) => {
      const target = targetOf(n);
      if (!n.read) markRead([n.id]);
      if (target) void router.navigate(target);
    },
    [markRead, router],
  );

  const desktop = useCallback((title: string, body: string, tag: string, onClick?: () => void) => {
    try {
      const alert = new window.Notification(title, { body, tag, icon: "/icon-192.png" });
      alert.onclick = () => {
        window.focus();
        onClick?.();
        alert.close();
      };
    } catch {
      /* some browsers only allow alerts from a service worker */
    }
  }, []);

  // When quiet hours end, the alerts they held go out as one.
  useEffect(() => {
    const timer = setInterval(() => {
      const prefs = readPrefs();
      if (!held.current.length || inQuietHours(prefs.quiet, new Date())) return;
      const batch = held.current;
      held.current = [];
      if (!prefs.desktop || window.Notification?.permission !== "granted") return;
      const [first] = batch;
      if (batch.length === 1 && first) desktop(first.title, first.subject, first.id, () => open(first)); // prettier-ignore
      else desktop(`${batch.length} updates during quiet hours`, "Open the bell in Animatrix to see them.", "quiet-hours"); // prettier-ignore
    }, 60_000);
    return () => clearInterval(timer);
  }, [desktop, open]);

  return useCallback(
    (n: NotificationView) => {
      addNotification(client, n);
      if (seen.current.has(n.id)) return;
      seen.current.add(n.id);
      if (Date.now() - new Date(n.createdAt).getTime() > FRESH_MS) return;
      const prefs = readPrefs();
      if (!prefs.alerts[n.kind]) return;

      const action = {
        label: n.kind === "failed" || n.kind === "finished" ? "Open" : "Review",
        onClick: () => open(n),
      };
      const description = n.detail ? `${n.subject}. ${n.detail}` : n.subject;
      if (n.kind === "failed") toast.error(n.title, { id: n.id, description, action });
      else toast(n.title, { id: n.id, description, action });

      if (
        !prefs.desktop ||
        !desktopSupported() ||
        window.Notification.permission !== "granted" ||
        document.visibilityState === "visible"
      )
        return;
      if (inQuietHours(prefs.quiet, new Date())) held.current.push(n);
      else desktop(n.title, description, n.id, () => open(n));
    },
    [client, desktop, open],
  );
}
