import { systemStatusSchema, type ComponentStatus } from "@animatrix/shared";
import { queryOptions } from "@tanstack/react-query";
import { apiGet } from "./api";

export const systemStatusQuery = queryOptions({
  queryKey: ["system", "status"],
  queryFn: ({ signal }) => apiGet("/api/v1/system/status", systemStatusSchema, { signal }),
  refetchInterval: 10_000,
  refetchIntervalInBackground: false,
  retry: 1,
});

export const STATUS_LABEL: Record<ComponentStatus, string> = {
  up: "Running",
  degraded: "Degraded",
  down: "Down",
};

export const OVERALL_LABEL: Record<ComponentStatus, string> = {
  up: "All services running",
  degraded: "Some services need attention",
  down: "A service is down",
};
