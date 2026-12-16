import type { SystemStatus } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { STATUS_LABEL, systemStatusQuery } from "@/lib/system-status";
import { StatusDot } from "./status-dot";

const ROWS: { key: keyof SystemStatus["components"]; label: string }[] = [
  { key: "api", label: "API" },
  { key: "database", label: "Database" },
  { key: "redis", label: "Job queue" },
  { key: "workers", label: "Workers" },
];

/** Service-by-service health: in the status popover and on the Jobs page. */
export function SystemHealthList() {
  const { data, error, isPending, isFetching, refetch, dataUpdatedAt } =
    useQuery(systemStatusQuery);

  if (isPending) {
    return (
      <div
        className="grid gap-3"
        role="status"
        aria-busy="true"
        aria-label="Loading service status"
      >
        {ROWS.map((r) => (
          <Skeleton key={r.key} className="h-4" />
        ))}
      </div>
    );
  }

  if (error) {
    const unreachable = error instanceof ApiError && error.isUnreachable;
    return (
      <div role="alert" className="grid justify-items-start gap-2">
        <p className="type-label text-red">
          {unreachable ? "Can't reach the API" : "Couldn't load the status"}
        </p>
        <p className="text-13 text-text-2">{error.message}</p>
        <Button size="sm" onClick={() => void refetch()} loading={isFetching} icon={<RefreshCw />}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <table className="w-full text-13">
        <caption className="sr-only">Service status</caption>
        <tbody>
          {ROWS.map(({ key, label }) => {
            const c = data.components[key];
            const detail =
              key === "workers"
                ? `${data.components.workers.count} online`
                : c.latencyMs !== undefined
                  ? `${c.latencyMs} ms`
                  : "";
            return (
              <tr key={key} className="border-b border-rule last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal text-text">
                  {label}
                  {c.error && <span className="block type-meta text-red">{c.error}</span>}
                </th>
                <td className="py-2 pr-3 text-right tabular-nums text-text-2">{detail}</td>
                <td className="w-28 py-2 text-right text-text-2">
                  <span className="inline-flex items-center gap-1.5">
                    <StatusDot status={c.status} />
                    {key === "workers" && c.status === "degraded"
                      ? "None running"
                      : STATUS_LABEL[c.status]}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex items-center justify-between type-meta text-text-2">
        <span>
          Version {data.version}, {data.mode === "demo" ? "demo mode" : "full mode"}
        </span>
        <span className="flex items-center gap-1">
          Checked{" "}
          <span className="tabular-nums">
            {new Date(dataUpdatedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7"
            aria-label="Refresh status"
            onClick={() => void refetch()}
            icon={<RefreshCw className={cn(isFetching && "animate-spin")} />}
          />
        </span>
      </div>
    </div>
  );
}
