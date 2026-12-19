import { createFileRoute } from "@tanstack/react-router";
import { firstProjectsQuery } from "@/features/projects/use-projects";
import { pageData } from "@/lib/route-data";
import { pageSearch } from "@/lib/use-page";
import { ProjectsPage } from "@/features/projects/projects-page";

export const Route = createFileRoute("/projects")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) => pageData(context.queryClient, firstProjectsQuery(deps.page)),
  component: ProjectsPage,
});
