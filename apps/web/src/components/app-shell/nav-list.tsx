import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { NAV_GROUPS } from "./nav";

export function NavList({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-px">
        {NAV_GROUPS.map((group, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <li aria-hidden className={cn("my-3 h-px bg-rule", collapsed ? "mx-3" : "mx-2")} />
            )}
            {group.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Tooltip content={label} side="right" disabled={!collapsed}>
                  <Link
                    to={to}
                    onClick={onNavigate}
                    activeOptions={{ exact: to === "/" }}
                    aria-label={collapsed ? label : undefined}
                    className={cn(
                      "group relative flex h-9 items-center gap-3 rounded-control px-2.5 type-label text-text-2 transition-colors duration-120",
                      "hover:bg-panel-2 hover:text-text",
                      "data-[status=active]:bg-panel-2 data-[status=active]:text-text",
                      collapsed && "justify-center px-0",
                    )}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span
                            aria-hidden
                            className="absolute -left-2 top-2 bottom-2 w-0.5 rounded-mark bg-blue"
                          />
                        )}
                        <Icon className={cn("size-[18px] shrink-0", isActive && "text-blue")} />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </>
                    )}
                  </Link>
                </Tooltip>
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}
