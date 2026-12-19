import { createFileRoute } from "@tanstack/react-router";
import { pageSearch } from "@/lib/use-page";
import { ProjectsPage } from "@/features/projects/projects-page";

export const Route = createFileRoute("/projects")({
  validateSearch: pageSearch,
  component: ProjectsPage,
});
