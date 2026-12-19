import { useState } from "react";
import { STEPS } from "@animatrix/shared";
import { usePage } from "@/lib/use-page";
import { useStudioOverview } from "../home/use-studio";

export const PROJECTS_PAGE_SIZE = 20;

const initial = { query: "", status: "", step: "", month: "", sort: "recent" };

export function useProjects() {
  const overview = useStudioOverview();
  const [filters, setFilters] = useState(initial);
  const [selectedId, select] = useState<string | null>(null);
  const [page, setPage] = usePage();
  const projects = overview.data?.projects ?? [];
  const visible = projects
    .filter(
      (p) =>
        p.title.toLowerCase().includes(filters.query.trim().toLowerCase()) &&
        (!filters.status || filters.status === p.status) &&
        (!filters.step || filters.step === p.step) &&
        p.updatedAt.startsWith(filters.month),
    )
    .sort((a, b) => {
      const byDate = b.updatedAt.localeCompare(a.updatedAt);
      const title = a.title.localeCompare(b.title);
      if (filters.sort === "title") return title || a.id.localeCompare(b.id);
      return (filters.sort === "oldest" ? -byDate : byDate) || title || a.id.localeCompare(b.id);
    });
  const pages = Math.max(1, Math.ceil(visible.length / PROJECTS_PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = visible.slice((current - 1) * PROJECTS_PAGE_SIZE, current * PROJECTS_PAGE_SIZE);
  // The preview follows the page: the chosen project if it's on it, else the page's first.
  const selected = paged.find((p) => p.id === selectedId) ?? paged[0];
  const checkpoints = overview.data?.checkpoints.filter((c) => c.projectId === selected?.id) ?? [];
  const months = [...new Set(projects.map((p) => p.updatedAt.slice(0, 7)))].sort().reverse();
  const steps = STEPS.filter((s) => projects.some((p) => p.step === s.kind));
  function update(field: keyof typeof initial, value: string) {
    setFilters((previous) => ({ ...previous, [field]: value }));
    setPage(1);
  }
  return {
    overview,
    projects,
    visible,
    paged,
    page: current,
    setPage,
    selected,
    select,
    selectedId,
    checkpoints,
    months,
    steps,
    filters,
    update,
    reset: () => {
      setFilters(initial);
      setPage(1);
    },
  };
}
