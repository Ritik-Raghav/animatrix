import {
  STEPS,
  videoSpec,
  type ProjectView,
  type StepKind,
  type StepView,
} from "@animatrix/shared";
import { freedNote } from "@/lib/disk";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, MoreHorizontal } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { GenreMenu, ToneMenu } from "@/components/direction-menus";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { usePageTitle } from "@/lib/use-page-title";
import { projectQuery, useDeleteProject, useUpdateProject } from "./project-api";
import { StepPanel } from "./step-panel";
import { STATE_LABEL, stateTone } from "./step-state";

const GROUPS: { title: string; steps: StepKind[] }[] = [
  { title: "Writing", steps: ["pitches", "research", "hooks", "beats", "script"] },
  {
    title: "Production",
    steps: ["voice", "timeline", "styleframes", "scenes", "sound", "render"],
  },
  { title: "Publishing", steps: ["publish"] },
];
const DEF = Object.fromEntries(STEPS.map((s) => [s.kind, s])) as Record<
  StepKind,
  (typeof STEPS)[number]
>;

const DOT: Record<ReturnType<typeof stateTone>, string> = {
  done: "bg-green",
  waiting: "bg-amber",
  rough: "bg-blue",
  key: "bg-red",
  neutral: "border border-text-3",
};

function StepDot({ step }: { step: StepView }) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-mark", DOT[stateTone(step)])} />;
}

/** The pipeline down the side: every step, its state, and which one is open. */
function PipelineRail({
  project,
  open,
  onOpen,
}: {
  project: ProjectView;
  open: StepKind;
  onOpen: (kind: StepKind) => void;
}) {
  return (
    <nav aria-label="Pipeline" className="hidden lg:block">
      {GROUPS.map((group) => (
        <div key={group.title} className="mb-5">
          <h2 className="mb-1.5 px-3 type-meta text-text-2">{group.title}</h2>
          <ol className="grid gap-px">
            {group.steps.map((kind) => {
              const step = project.steps.find((s) => s.kind === kind)!;
              const selected = kind === open;
              return (
                <li key={kind}>
                  <button
                    type="button"
                    aria-current={selected ? "step" : undefined}
                    onClick={() => onOpen(kind)}
                    className={cn(
                      "grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 rounded-control border-l-2 py-2 pl-2.5 pr-3 text-left text-14 hover:bg-panel-2",
                      selected ? "border-blue bg-blue-wash text-text" : "border-transparent",
                      !step.runnable && !selected && "text-text-2",
                    )}
                  >
                    <span className="type-meta tabular-nums text-text-2">{DEF[kind].number}</span>
                    <span className={cn("truncate", selected && "font-medium")}>
                      {DEF[kind].label}
                    </span>
                    <StepDot step={step} />
                    <span className="sr-only">, {STATE_LABEL[step.state]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </nav>
  );
}

/** Below the large breakpoint the rail becomes one choice. */
function StepPicker({
  project,
  open,
  onOpen,
}: {
  project: ProjectView;
  open: StepKind;
  onOpen: (kind: StepKind) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5 lg:hidden">
      <label htmlFor={id} className="type-label">
        Step
      </label>
      <select
        id={id}
        value={open}
        onChange={(e) => onOpen(e.target.value as StepKind)}
        className="h-11 w-full rounded-control border border-rule-strong bg-panel px-3 text-16 text-text"
      >
        {GROUPS.map((group) => (
          <optgroup key={group.title} label={group.title}>
            {group.steps.map((kind) => {
              const step = project.steps.find((s) => s.kind === kind)!;
              return (
                <option key={kind} value={kind}>
                  {`${DEF[kind].number} ${DEF[kind].label} (${STATE_LABEL[step.state].toLowerCase()})`}
                </option>
              );
            })}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function ProjectMenu({ project }: { project: ProjectView }) {
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteProject();
  const update = useUpdateProject(project.id);
  const navigate = useNavigate();
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Project options"
            className="pointer-coarse:size-11"
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem
            onSelect={() =>
              update.mutate(
                { status: project.status === "archived" ? "active" : "archived" },
                {
                  onSuccess: (p) =>
                    toast(p.status === "archived" ? "Project archived" : "Project restored"),
                  onError: (err) => toast.error(err.message),
                },
              )
            }
          >
            {project.status === "archived" ? "Restore from archive" : "Archive"}
          </MenuItem>
          <MenuItem className="text-red" onSelect={() => setConfirming(true)}>
            Delete project
          </MenuItem>
        </MenuContent>
      </Menu>
      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Delete {project.title}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              This can’t be undone. Its drafts, voiceover, animation and renders are deleted, and
              their files are removed from this computer. If it came from the Topic queue, the topic
              goes back to the queue. To keep it out of the way instead, archive it.
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost" className="h-11 px-3">
                  Keep it
                </Button>
              </DialogClose>
              <Button
                variant="danger"
                className="h-11 px-4"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(project.id, {
                    onSuccess: ({ freedBytes }) => {
                      toast(`${project.title} deleted`, { description: freedNote(freedBytes) });
                      void navigate({ to: "/projects" });
                    },
                    onError: (err) =>
                      toast.error("It wasn't deleted", { description: err.message }),
                  })
                }
              >
                Delete permanently
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** The video's genre and tone. A change applies to the steps run from now on. */
function DirectionRow({ project }: { project: ProjectView }) {
  const update = useUpdateProject(project.id);
  const save = (direction: Partial<Pick<ProjectView["brief"], "genre" | "tone">>) =>
    update.mutate(
      { direction },
      {
        onSuccess: () =>
          toast("Direction changed", { description: "The next step you run follows it." }),
        onError: (err) => toast.error("It wasn’t changed", { description: err.message }),
      },
    );
  return (
    <div className="-ml-2 mt-1.5 flex flex-wrap gap-1">
      <GenreMenu
        value={project.brief.genre}
        onChange={(genre) => save({ genre })}
        disabled={update.isPending}
      />
      <ToneMenu
        value={project.brief.tone}
        onChange={(tone) => save({ tone })}
        disabled={update.isPending}
      />
    </div>
  );
}

/**
 * One video (F06): the pipeline down the side, the open step's work beside it. Drafts wait
 * for the creator at every checkpoint (F07).
 */
export function ProjectPage({
  projectId,
  step,
  onStep,
}: {
  projectId: string;
  step: StepKind | undefined;
  onStep: (kind: StepKind) => void;
}) {
  const query = useQuery({
    ...projectQuery(projectId),
    // A fallback while a step runs, in case the live stream is down.
    refetchInterval: (q) =>
      q.state.data?.steps.some((s) => s.state === "queued" || s.state === "running")
        ? 4_000
        : false,
  });
  usePageTitle(query.data?.title ?? "Project");
  const project = query.data;
  const open = step ?? project?.currentStep ?? "pitches";
  // Pin the opening step, so finishing it doesn't move the screen on by itself.
  const pin = project && !step ? project.currentStep : null;
  useEffect(() => {
    if (pin) onStep(pin);
  }, [pin, onStep]);

  if (query.isError)
    return (
      <Page className="max-w-[1180px]">
        <div role="alert" className="grid justify-items-start gap-3 py-6">
          <h1 className="type-title">This project didn't open</h1>
          <p className="text-14 text-text-2">{query.error.message}</p>
          <div className="flex gap-2">
            <Button onClick={() => void query.refetch()}>Try again</Button>
            <Button variant="ghost" asChild>
              <Link to="/projects">All projects</Link>
            </Button>
          </div>
        </div>
      </Page>
    );

  return (
    <Page className="max-w-[1180px]">
      <Link
        to="/projects"
        className="mb-5 inline-flex items-center gap-1.5 rounded-control text-13 text-text-2 hover:text-text"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Projects
      </Link>
      {!project ? (
        <div className="grid gap-4" aria-busy="true" aria-label="Loading the project">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="mt-6 h-72" />
        </div>
      ) : (
        <>
          <header className="mb-8 flex items-start justify-between gap-4 border-b border-rule pb-6">
            <div className="min-w-0">
              <h1 className="type-title text-balance wrap-anywhere">{project.title}</h1>
              <p className="mt-2 max-w-[68ch] text-14 text-text-2 wrap-anywhere">
                {project.brief.topic}
              </p>
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-13 text-text-2">
                <span>{videoSpec(project.brief).label}</span>
                <span>
                  Started{" "}
                  {new Date(project.createdAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
                {project.status === "archived" && <span className="text-text">Archived</span>}
              </p>
              <DirectionRow project={project} />
            </div>
            <ProjectMenu project={project} />
          </header>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
            <PipelineRail project={project} open={open} onOpen={onStep} />
            <StepPicker project={project} open={open} onOpen={onStep} />
            <StepPanel
              key={open}
              project={project}
              step={project.steps.find((s) => s.kind === open)!}
              onOpen={onStep}
            />
          </div>
        </>
      )}
    </Page>
  );
}
