import { STEPS } from "@animatrix/shared";
import { ProgressStrip } from "@/components/progress-strip";
import { STATUS } from "../../projects/status";
import type { ProjectSummary } from "../types";

export function ProjectProgress({ project }: { project: ProjectSummary }) {
  const index = STEPS.findIndex((s) => s.kind === project.step);
  return (
    <div className="grid gap-2">
      <ProgressStrip step={project.step} tone={STATUS[project.status].strip} />
      <div className="flex items-center justify-between gap-2 text-13 text-text-2">
        <span>{STEPS[index]?.label}</span>
        <span className="type-meta tabular-nums">
          Step {index + 1} of {STEPS.length}
        </span>
      </div>
    </div>
  );
}
