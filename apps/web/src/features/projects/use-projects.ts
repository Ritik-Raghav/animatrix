import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { STEPS, type ProjectsQuery } from "@animatrix/shared";
import { usePage } from "@/lib/use-page";
import { studioService } from "../home/use-studio";

export const PROJECTS_PAGE_SIZE = 20;

/** One page of the Projects list: the hook's query, and the route loader's for page `n`. */
export const projectsListQuery = (query: ProjectsQuery) =>
  queryOptions({
    queryKey: ["studio", "projects", query],
    queryFn: () => studioService.getProjects(query),
    placeholderData: keepPreviousData,
  });
export const firstProjectsQuery = (page: number) =>
  projectsListQuery({ page, pageSize: PROJECTS_PAGE_SIZE, q: "", sort: "recent" });

const initial = { query: "", status: "", step: "", month: "", sort: "recent" };

/**
 * The Projects page: filters, order and paging run in the backend, a page at a time. The
 * page is kept in the address; changing a filter starts again from page 1.
 */
export function useProjects() {
  const [filters, setFilters] = useState(initial);
  const [selectedId, select] = useState<string | null>(null);
  const [page, setPage] = usePage();
  const query = {
    page,
    pageSize: PROJECTS_PAGE_SIZE,
    q: filters.query.trim(),
    status: filters.status || undefined,
    step: filters.step || undefined,
    month: filters.month || undefined,
    sort: filters.sort,
  } as ProjectsQuery;
  const list = useQuery(projectsListQuery(query));
  const data = list.data;
  const paged = data?.projects ?? [];
  // The preview follows the page: the chosen project if it's on it, else the page's first.
  const selected = paged.find((p) => p.id === selectedId) ?? paged[0];
  const checkpoints = data?.checkpoints.filter((c) => c.projectId === selected?.id) ?? [];
  const steps = STEPS.filter((s) => data?.steps.includes(s.kind));
  function update(field: keyof typeof initial, value: string) {
    setFilters((previous) => ({ ...previous, [field]: value }));
    setPage(1);
  }
  return {
    list,
    /** Every project, whatever the filters. */
    all: data?.all ?? 0,
    /** Projects matching the filters, across all pages. */
    total: data?.total ?? 0,
    paged,
    page,
    setPage,
    selected,
    select,
    selectedId,
    checkpoints,
    months: data?.months ?? [],
    steps,
    filters,
    update,
    reset: () => {
      setFilters(initial);
      setPage(1);
    },
  };
}
