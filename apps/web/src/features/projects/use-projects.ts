import { useState } from "react";
import { STEPS } from "@animatrix/shared";
import { useStudioOverview } from "../home/use-studio";

const initial = { query: "", status: "", step: "", month: "", sort: "recent" };

export function useProjects() {
  const overview = useStudioOverview();
  const [filters, setFilters] = useState(initial);
  const [selectedId, select] = useState<string | null>(null);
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
  const selected = visible.find((p) => p.id === selectedId) ?? visible[0];
  const checkpoints = overview.data?.checkpoints.filter((c) => c.projectId === selected?.id) ?? [];
  const months = [...new Set(projects.map((p) => p.updatedAt.slice(0, 7)))].sort().reverse();
  const steps = STEPS.filter((s) => projects.some((p) => p.step === s.kind));
  function update(field: keyof typeof initial, value: string) {
    setFilters((previous) => ({ ...previous, [field]: value }));
  }
  return {
    overview,
    projects,
    visible,
    selected,
    select,
    selectedId,
    checkpoints,
    months,
    steps,
    filters,
    update,
    reset: () => setFilters(initial),
  };
}
