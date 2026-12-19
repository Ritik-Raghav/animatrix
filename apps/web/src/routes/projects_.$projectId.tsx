import { STEP_KINDS, type StepKind } from "@animatrix/shared";
import { projectQuery } from "@/features/projects/project-api";
import { pageData } from "@/lib/route-data";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { ProjectPage } from "@/features/projects/project-page";

export const Route = createFileRoute("/projects_/$projectId")({
  loader: ({ context, params }) => pageData(context.queryClient, projectQuery(params.projectId)),
  component: ProjectRoute,
  validateSearch: (search: Record<string, unknown>): { step?: StepKind } =>
    STEP_KINDS.includes(search.step as StepKind) ? { step: search.step as StepKind } : {},
});

function ProjectRoute() {
  const { projectId } = Route.useParams();
  const { step } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const onStep = useCallback(
    (next: StepKind) => void navigate({ search: { step: next }, replace: true }),
    [navigate],
  );
  return <ProjectPage projectId={projectId} step={step} onStep={onStep} />;
}
