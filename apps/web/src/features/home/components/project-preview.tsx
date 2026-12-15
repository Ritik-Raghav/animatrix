import { ChevronRight } from "lucide-react";
import { Frame } from "@/components/frame";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { STATUS } from "../../projects/status";
import { ArtworkSvg } from "../artwork/artwork";
import { formatDay } from "../format";
import type { Checkpoint, ProjectSummary, StudioOverview } from "../types";
import { useStudioChange } from "../use-studio";
import { ProjectProgress } from "./project-progress";
import { ReelControls } from "./reel-controls";

export function ProjectPreview({
  project,
  data,
  onProject,
  onReview,
}: {
  project: ProjectSummary;
  data: StudioOverview;
  onProject: (id: string) => void;
  onReview: (item: Checkpoint) => void;
}) {
  const position = data.projects.findIndex((p) => p.id === project.id);
  const previous = data.projects[position - 1];
  const next = data.projects[position + 1];
  const pending = data.checkpoints.filter((c) => c.projectId === project.id);
  const events = data.activity.filter((a) => a.projectId === project.id);
  const status = STATUS[project.status];
  const change = useStudioChange();
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Chip tone={status.tone}>{status.label}</Chip>
        {data.projects.length > 1 && (
          <ReelControls
            position={position + 1 + " of " + data.projects.length}
            previous={previous ? () => onProject(previous.id) : undefined}
            next={next ? () => onProject(next.id) : undefined}
          />
        )}
      </div>
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-6">
        <div className="grid content-start gap-3">
          <Frame runtime={project.runtime}>
            <div
              key={project.id}
              className="size-full motion-safe:animate-[fade-in_var(--dur-base)_var(--ease-out)]"
            >
              <ArtworkSvg artwork={project.artwork} />
            </div>
          </Frame>
          <ProjectProgress project={project} />
        </div>
        <div className="grid min-w-0 content-start gap-4">
          <div aria-live="polite" aria-atomic="true">
            <DialogTitle className="type-heading">{project.title}</DialogTitle>
            <DialogDescription className="mt-1 text-14 text-text-2">
              {project.statusText}
            </DialogDescription>
          </div>
          {pending.length > 0 && (
            <div>
              <h3 className="mb-2 type-label">Pending decisions</h3>
              <div className="divide-y divide-rule border-y border-rule">
                {pending.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left text-14 hover:bg-panel-2 hover:text-blue"
                    onClick={() => onReview(c)}
                  >
                    {c.action}
                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          )}
          {events.length > 0 ? (
            <div>
              <h3 className="mb-1 type-label">Recent activity</h3>
              <ul className="divide-y divide-rule">
                {events.slice(0, 3).map((a) => (
                  <li
                    key={a.id}
                    className="flex min-h-11 items-center gap-3 py-1.5 text-13 text-text-2"
                  >
                    <span className="min-w-0 flex-1">{a.text}</span>
                    <time dateTime={a.at} className="shrink-0 tabular-nums">
                      {formatDay(a.at)}
                    </time>
                    {a.decisionId && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-mr-2 pointer-coarse:h-11"
                        aria-label={"Undo: " + a.text}
                        disabled={change.isPending}
                        onClick={() =>
                          a.decisionId && change.mutate({ type: "undo", id: a.decisionId })
                        }
                      >
                        Undo
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {change.isError && (
                <p role="alert" className="mt-2 text-13 text-red">
                  {change.error.message}
                </p>
              )}
            </div>
          ) : (
            <p className="text-13 text-text-2">
              Updated <time dateTime={project.updatedAt}>{formatDay(project.updatedAt)}</time>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
