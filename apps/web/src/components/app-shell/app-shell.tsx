import { Outlet, useRouterState } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useState } from "react";
import { CommandPalette } from "@/components/command-palette";
import { STORAGE_KEYS, storage } from "@/lib/storage";
import { useHotkey } from "@/lib/use-hotkey";
import { Header } from "./header";
import { useLiveEvents } from "@/lib/use-live-events";
import { NavigationProgress } from "./navigation-progress";
import { Sidebar } from "./sidebar";

export function AppShell() {
  const [collapsed, setCollapsed] = useState(
    () => storage.get(STORAGE_KEYS.sidebarCollapsed) === "true",
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useLiveEvents();

  const toggleSidebar = () =>
    setCollapsed((c) => {
      storage.set(STORAGE_KEYS.sidebarCollapsed, String(!c));
      return !c;
    });

  useHotkey("k", () => setPaletteOpen((o) => !o), { mod: true });
  useHotkey("[", toggleSidebar);

  return (
    <div className="flex min-h-dvh">
      <NavigationProgress />
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-blue px-4 py-2 text-on-blue focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenPalette={() => setPaletteOpen(true)} />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <motion.div
            key={pathname}
            // The data is usually ready by now (route loaders), so a short settle is enough.
            initial={{ opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.7, 0.1, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
