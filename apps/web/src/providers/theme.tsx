import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { STORAGE_KEYS, storage } from "@/lib/storage";
import {
  applyTheme,
  ThemeContext,
  type ResolvedTheme,
  type ThemePreference,
} from "./theme-context";

/** Graphite (dark) unless the operating system explicitly asks for light. */
const LIGHT_QUERY = "(prefers-color-scheme: light)";

const isPreference = (v: string | null): v is ThemePreference =>
  v === "system" || v === "light" || v === "dark";

const systemTheme = (): ResolvedTheme =>
  window.matchMedia(LIGHT_QUERY).matches ? "light" : "dark";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    const saved = storage.get(STORAGE_KEYS.theme);
    return isPreference(saved) ? saved : "system";
  });
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);

  // Follow the operating system while the preference is "system".
  useEffect(() => {
    const mq = window.matchMedia(LIGHT_QUERY);
    const onChange = () => setSystem(mq.matches ? "light" : "dark");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = preference === "system" ? system : preference;
  useEffect(() => applyTheme(resolved), [resolved]);

  const setPreference = useCallback((p: ThemePreference) => {
    setPreferenceState(p);
    storage.set(STORAGE_KEYS.theme, p);
  }, []);

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );
  return <ThemeContext value={value}>{children}</ThemeContext>;
}
