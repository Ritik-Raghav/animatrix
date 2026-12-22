import { NOTIFICATION_KINDS, type NotificationKind } from "@animatrix/shared";
import { useSyncExternalStore } from "react";
import { z } from "zod";
import { STORAGE_KEYS, storage } from "@/lib/storage";

/**
 * Notification preferences for this browser (F25). The bell always lists everything; these
 * choose what also pops up, whether desktop alerts are on, and the quiet hours that hold them.
 */
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const prefsSchema = z.object({
  alerts: z.object(
    Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, z.boolean().catch(true)])) as Record<
      NotificationKind,
      z.ZodCatch<z.ZodBoolean>
    >,
  ),
  desktop: z.boolean().catch(false),
  quiet: z.object({
    on: z.boolean().catch(false),
    from: timeSchema.catch("22:00"),
    to: timeSchema.catch("08:00"),
  }),
});
export type NotificationPrefs = z.infer<typeof prefsSchema>;

export const DEFAULT_PREFS: NotificationPrefs = {
  alerts: { checkpoint: true, render: true, finished: true, failed: true },
  desktop: false,
  quiet: { on: false, from: "22:00", to: "08:00" },
};

let cache: { raw: string | null; prefs: NotificationPrefs } | null = null;

export function readPrefs(): NotificationPrefs {
  const raw = storage.get(STORAGE_KEYS.notifications);
  if (cache && cache.raw === raw) return cache.prefs;
  let prefs = DEFAULT_PREFS;
  if (raw) {
    try {
      const parsed = prefsSchema.safeParse(JSON.parse(raw));
      if (parsed.success) prefs = parsed.data;
    } catch {
      /* keep the defaults */
    }
  }
  cache = { raw, prefs };
  return prefs;
}

const listeners = new Set<() => void>();

export function writePrefs(update: (prefs: NotificationPrefs) => NotificationPrefs): void {
  storage.set(STORAGE_KEYS.notifications, JSON.stringify(update(readPrefs())));
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed them.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.notifications) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useNotificationPrefs(): NotificationPrefs {
  return useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_PREFS);
}

const minutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** True when `now` falls in the quiet window, which may run past midnight (22:00 to 08:00). */
export function inQuietHours(quiet: NotificationPrefs["quiet"], now: Date): boolean {
  if (!quiet.on) return false;
  const from = minutes(quiet.from);
  const to = minutes(quiet.to);
  const at = now.getHours() * 60 + now.getMinutes();
  if (from === to) return false;
  return from < to ? at >= from && at < to : at >= from || at < to;
}
