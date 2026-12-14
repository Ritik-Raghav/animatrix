import { useQuery } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { OVERALL_LABEL, systemStatusQuery } from "@/lib/system-status";
import { StatusDot } from "./status-dot";
import { SystemHealthList } from "./system-health";

/** The status line in the sidebar footer, like an editor's status bar. Click for details. */
export function StatusIndicator({ collapsed = false }: { collapsed?: boolean }) {
  const { data, isPending, isError } = useQuery(systemStatusQuery);
  const status = isError ? "down" : (data?.status ?? "unknown");
  const label = isPending
    ? "Checking services"
    : isError
      ? "API unreachable"
      : OVERALL_LABEL[data.status];

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`System status: ${label}`}
        className={cn(
          "flex h-8 w-full items-center gap-3 rounded-control px-2.5 text-left type-label text-text-2 transition-colors duration-120 hover:bg-panel-2 hover:text-text",
          collapsed && "justify-center px-0",
        )}
      >
        <span className="grid size-[18px] place-items-center">
          <StatusDot status={status} />
        </span>
        {!collapsed && <span className="truncate">{label}</span>}
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="p-4">
        <h2 className="mb-2 type-label text-text">Services</h2>
        <SystemHealthList />
      </PopoverContent>
    </Popover>
  );
}
