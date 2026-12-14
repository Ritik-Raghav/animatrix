import { Bell, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip } from "@/components/ui/tooltip";
import { isMac } from "@/lib/use-hotkey";
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

export function Header({ onOpenPalette }: { onOpenPalette: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-[var(--header-height)] shrink-0 items-center gap-2 border-b border-rule bg-bg px-3 md:px-6">
      <MobileNav />
      <button
        type="button"
        onClick={onOpenPalette}
        className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-control border border-rule bg-transparent px-3 text-left type-label text-text-2 transition-colors duration-120 hover:border-rule-strong hover:text-text sm:max-w-[22rem]"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate font-normal sm:hidden">Search</span>
        <span className="truncate font-normal max-sm:hidden">
          Search projects, scenes and actions
        </span>
        <span className="ml-auto hidden items-center gap-1 sm:flex">
          <Kbd>{isMac() ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <div className="ml-auto flex items-center gap-0.5">
        <ThemeToggle />
        <Tooltip content="Notifications arrive with milestone M8">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Notifications (not available yet)"
            aria-disabled="true"
            icon={<Bell />}
          />
        </Tooltip>
      </div>
    </header>
  );
}
