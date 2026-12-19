import { jobPageSchema } from "@animatrix/shared";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export const FILTERS = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "failed", label: "Failed" },
] as const;
export type Filter = (typeof FILTERS)[number]["value"];

export const JOBS_PAGE_SIZE = 25;
export const jobsQuery = (filter: Filter, page: number) =>
  queryOptions({
    queryKey: ["jobs", filter, page],
    queryFn: ({ signal }) =>
      apiGet(
        `/api/v1/jobs?${new URLSearchParams({
          ...(filter === "all" ? {} : { state: filter }),
          page: String(page),
          pageSize: String(JOBS_PAGE_SIZE),
        }).toString()}`,
        jobPageSchema,
        { signal },
      ),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
