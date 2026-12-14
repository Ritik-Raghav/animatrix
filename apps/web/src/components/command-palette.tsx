import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Command } from "cmdk";
import { Monitor, Moon, RefreshCw, Search, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { systemStatusQuery } from "@/lib/system-status";
import { useTheme } from "@/providers/theme-context";
import { NAV_ITEMS } from "./app-shell/nav";

function Item({
  children,
  onSelect,
  value,
  keywords,
}: {
  children: ReactNode;
  onSelect: () => void;
  value: string;
  keywords?: string[];
}) {
  return (
    <Command.Item
      value={value}
      {...(keywords ? { keywords } : {})}
      onSelect={onSelect}
      className="flex h-9 cursor-pointer items-center gap-3 rounded-control px-2.5 text-14 text-text data-[selected=true]:bg-panel-2 [&_svg]:size-4 [&_svg]:text-text-2 data-[selected=true]:[&_svg]:text-blue"
    >
      {children}
    </Command.Item>
  );
}

const groupClass =
  "px-2 py-1 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:type-meta [&_[cmdk-group-heading]]:text-text-2";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setPreference } = useTheme();

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Search for a page or an action</DialogDescription>
        <Command loop label="Command palette">
          <div className="flex items-center gap-3 border-b border-rule px-4">
            <Search className="size-4 shrink-0 text-text-2" />
            <Command.Input
              autoFocus
              placeholder="Type a command or search"
              className="h-12 w-full bg-transparent text-16 text-text outline-none"
            />
            <Kbd>Esc</Kbd>
          </div>
          <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto overscroll-contain py-1">
            <Command.Empty className="px-4 py-8 text-center text-14 text-text-2">
              Nothing matches. Try “projects” or “theme”.
            </Command.Empty>
            <Command.Group heading="Go to" className={groupClass}>
              {NAV_ITEMS.map(({ to, label, icon: Icon, keywords }) => (
                <Item
                  key={to}
                  value={label}
                  keywords={["go", "open", ...(keywords ?? [])]}
                  onSelect={() => run(() => void navigate({ to }))}
                >
                  <Icon />
                  {label}
                </Item>
              ))}
            </Command.Group>
            <Command.Group heading="Appearance" className={groupClass}>
              <Item
                value="Graphite theme"
                keywords={["dark", "theme", "appearance"]}
                onSelect={() => run(() => setPreference("dark"))}
              >
                <Moon /> Graphite theme
              </Item>
              <Item
                value="Paper theme"
                keywords={["light", "theme", "appearance"]}
                onSelect={() => run(() => setPreference("light"))}
              >
                <Sun /> Paper theme
              </Item>
              <Item
                value="Match system theme"
                keywords={["auto", "theme", "appearance"]}
                onSelect={() => run(() => setPreference("system"))}
              >
                <Monitor /> Match system theme
              </Item>
            </Command.Group>
            <Command.Group heading="Services" className={groupClass}>
              <Item
                value="Refresh service status"
                keywords={["health", "check", "system"]}
                onSelect={() =>
                  run(() => {
                    void queryClient.invalidateQueries({ queryKey: systemStatusQuery.queryKey });
                    toast("Checking services");
                  })
                }
              >
                <RefreshCw /> Refresh service status
              </Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
