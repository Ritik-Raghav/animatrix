/**
 * localStorage that never throws (private windows, blocked storage, quota). Only for
 * per-browser conveniences like the theme or a collapsed sidebar.
 */
export const storage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

export const STORAGE_KEYS = {
  theme: "animatrix:theme",
  sidebarCollapsed: "animatrix:sidebar-collapsed",
  notifications: "animatrix:notifications",
  direction: "animatrix:direction",
} as const;
