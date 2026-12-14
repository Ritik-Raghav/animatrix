import { Link } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Lockup } from "@/components/brand/logo";
import { StatusIndicator } from "@/components/status/status-indicator";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { NavList } from "./nav-list";

/**
 * Desktop sidebar. Between 768 and 1023 px it is always the 56 px rail (DESIGN.md section 11);
 * from 1024 px the user's collapse choice applies.
 */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const rail = collapsed;
  return (
    <aside
      aria-label="Sidebar"
      data-collapsed={collapsed}
      className={cn(
        "group/sidebar sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-rule bg-bg transition-[width] duration-240 ease-out md:flex",
        "w-[var(--sidebar-collapsed)]",
        !collapsed && "lg:w-[var(--sidebar-expanded)]",
      )}
    >
      <div
        className={cn(
          "flex h-[var(--header-height)] items-center px-4",
          "max-lg:justify-center max-lg:px-0",
          rail && "justify-center px-0",
        )}
      >
        <Link to="/" aria-label="Animatrix home" className="rounded-control">
          <Lockup showWordmark={!rail} wordmarkClassName="max-lg:hidden" />
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 pt-3">
        <SidebarResponsive collapsed={rail}>{(c) => <NavList collapsed={c} />}</SidebarResponsive>
      </div>

      <div className="flex flex-col gap-1 border-t border-rule p-2">
        <SidebarResponsive collapsed={rail}>
          {(c) => <StatusIndicator collapsed={c} />}
        </SidebarResponsive>
        <Tooltip
          side="right"
          content={
            <span className="flex items-center gap-2">
              {collapsed ? "Expand sidebar" : "Collapse sidebar"} <Kbd>[</Kbd>
            </span>
          }
        >
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="hidden h-8 items-center gap-3 rounded-control px-2.5 type-label text-text-2 transition-colors duration-120 hover:bg-panel-2 hover:text-text lg:flex data-[rail=true]:justify-center data-[rail=true]:px-0"
            data-rail={rail}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-[18px]" />
            ) : (
              <PanelLeftClose className="size-[18px]" />
            )}
            {!collapsed && <span>Collapse</span>}
          </button>
        </Tooltip>
      </div>
    </aside>
  );
}

/**
 * Renders the rail version below 1024 px and the user's choice above it, without JavaScript
 * media queries: both versions are in the DOM and CSS shows one.
 */
function SidebarResponsive({
  collapsed,
  children,
}: {
  collapsed: boolean;
  children: (collapsed: boolean) => React.ReactNode;
}) {
  if (collapsed) return <>{children(true)}</>;
  return (
    <>
      <div className="lg:hidden">{children(true)}</div>
      <div className="max-lg:hidden">{children(false)}</div>
    </>
  );
}
