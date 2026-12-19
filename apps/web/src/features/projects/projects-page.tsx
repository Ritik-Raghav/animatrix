import { useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { STEPS } from "@animatrix/shared";
import { ChevronDown, Plus, Search } from "lucide-react";
import { Frame } from "@/components/frame";
import { Page, PageHeader } from "@/components/page";
import { ProgressStrip } from "@/components/progress-strip";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ArtworkSvg } from "../home/artwork/artwork";
import { formatDay } from "../home/format";
import type { Checkpoint, ProjectSummary } from "../home/types";
import { STATUS } from "./status";
import { PROJECTS_PAGE_SIZE, useProjects } from "./use-projects";
import { Pagination } from "@/components/pagination";

const field =
  "h-11 md:h-9 pointer-coarse:h-11 min-w-0 rounded-control border border-rule-strong bg-panel-2 px-3 text-13 text-text";
const monthLabel = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Filters({ model }: { model: ReturnType<typeof useProjects> }) {
  const { filters, update, steps, months } = model;
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]">
      <label className="relative col-span-2 md:col-span-4 xl:col-span-1">
        <Search
          aria-hidden
          size={16}
          strokeWidth={1.5}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-text-2"
        />
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search projects"
          className={cn(field, "w-full pl-9 placeholder:text-text-2")}
          value={filters.query}
          onChange={(e) => update("query", e.target.value)}
        />
      </label>
      <select
        aria-label="Project status"
        className={field}
        value={filters.status}
        onChange={(e) => update("status", e.target.value)}
      >
        <option value="">All statuses</option>
        {Object.entries(STATUS).map(([key, s]) => (
          <option key={key} value={key}>
            {s.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Pipeline step"
        className={field}
        value={filters.step}
        onChange={(e) => update("step", e.target.value)}
      >
        <option value="">All steps</option>
        {steps.map((s) => (
          <option key={s.kind} value={s.kind}>
            {s.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Updated month"
        className={field}
        value={filters.month}
        onChange={(e) => update("month", e.target.value)}
      >
        <option value="">All dates</option>
        {months.map((m) => (
          <option key={m} value={m}>
            {monthLabel.format(new Date(m + "-01"))}
          </option>
        ))}
      </select>
      <select
        aria-label="Sort projects"
        className={field}
        value={filters.sort}
        onChange={(e) => update("sort", e.target.value)}
      >
        <option value="recent">Last updated</option>
        <option value="oldest">Oldest first</option>
        <option value="title">Title A–Z</option>
      </select>
    </div>
  );
}

function Preview({
  project,
  checkpoints,
  live,
}: {
  project: ProjectSummary;
  checkpoints: Checkpoint[];
  /** True for projects from the projects API, which open on their own screen. */
  live: boolean;
}) {
  const step = STEPS.find((s) => s.kind === project.step);
  return (
    <section aria-label="Project preview" className="grid gap-4">
      <Frame runtime={project.runtime}>
        <ArtworkSvg artwork={project.artwork} />
      </Frame>
      <h2 className="type-heading">{project.title}</h2>
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="type-label">{step?.label}</span>
          <Chip tone={STATUS[project.status].tone}>{STATUS[project.status].label}</Chip>
        </div>
        <ProgressStrip step={project.step} tone={STATUS[project.status].strip} />
        <p className="text-14 text-text-2">{project.statusText}</p>
      </div>
      {live && (
        <Button asChild variant="primary" className="w-fit pointer-coarse:h-11">
          <Link to="/projects/$projectId" params={{ projectId: project.id }}>
            Open project
          </Link>
        </Button>
      )}
      {checkpoints.length > 0 && (
        <div className="border-t border-rule pt-4">
          <h3 className="type-label">Pending decisions</h3>
          <ul className="mt-2 grid gap-2">
            {checkpoints.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 text-14">
                <span>{c.action}</span>
                <time dateTime={c.since} className="shrink-0 text-13 tabular-nums text-text-2">
                  {formatDay(c.since)}
                </time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const wide = window.matchMedia("(min-width: 80rem)");
function subscribe(listener: () => void) {
  wide.addEventListener("change", listener);
  return () => wide.removeEventListener("change", listener);
}

export function ProjectsPage() {
  const split = useSyncExternalStore(subscribe, () => wide.matches);
  const model = useProjects();
  const { overview, projects, visible, paged, page, setPage, selected, selectedId, select, checkpoints, reset } = model; // prettier-ignore
  const preview = selected && (
    <Preview live={!overview.data?.isSample} project={selected} checkpoints={checkpoints} />
  );
  return (
    <Page>
      <PageHeader
        title="Projects"
        description={overview.data?.isSample ? "Sample data" : undefined}
        actions={
          <Button asChild variant="primary" className="h-11 md:h-9 pointer-coarse:h-11">
            <Link to="/">
              <Plus aria-hidden strokeWidth={1.5} />
              {overview.data && !projects.length ? "Start your first video" : "Start a video"}
            </Link>
          </Button>
        }
      />
      {overview.isPending ? (
        <div role="status" aria-label="Loading projects" className="grid gap-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : overview.isError ? (
        <div role="alert" className="grid justify-items-start gap-3">
          <p>Projects couldn’t load.</p>
          <Button onClick={() => void overview.refetch()}>Try again</Button>
        </div>
      ) : !projects.length ? (
        <p>Your videos will appear here once you start a project.</p>
      ) : (
        <>
          <Filters model={model} />
          <p role="status" className="my-4 type-label tabular-nums text-text-2">
            {visible.length} {visible.length === 1 ? "project" : "projects"}
          </p>
          {!selected ? (
            <div className="grid justify-items-start gap-4 border-t border-rule py-6">
              <p>No projects match these filters.</p>
              <Button onClick={reset}>Clear filters</Button>
            </div>
          ) : (
            <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <ul aria-label="Projects" className="divide-y divide-rule border-y border-rule">
                {paged.map((p) => {
                  const active = p.id === selected.id;
                  const expanded = p.id === selectedId;
                  const highlighted = split ? active : expanded;
                  const status = STATUS[p.status];
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-label={p.title}
                        aria-expanded={split ? undefined : expanded}
                        aria-pressed={split ? active : undefined}
                        onClick={() => select(!split && expanded ? null : p.id)}
                        className={cn(
                          "flex w-full items-center gap-3 border-l-2 border-transparent px-2 py-4 text-left transition-colors duration-120 hover:bg-panel-2 sm:gap-4 sm:px-4",
                          highlighted && "border-blue bg-blue-wash",
                        )}
                      >
                        <Frame className="w-24 shrink-0 sm:w-36" runtime={p.runtime}>
                          <ArtworkSvg artwork={p.artwork} />
                        </Frame>
                        <span className="grid min-w-0 flex-1 gap-2">
                          <span className="text-14 font-semibold sm:text-16">{p.title}</span>
                          <span
                            className={cn(
                              "flex flex-wrap items-center gap-2 text-13",
                              highlighted ? "text-text" : "text-text-2",
                            )}
                          >
                            <Chip tone={status.tone} className="bg-panel">
                              {status.label}
                            </Chip>
                            {STEPS.find((s) => s.kind === p.step)?.label}
                          </span>
                        </span>
                        <time
                          dateTime={p.updatedAt}
                          className={cn(
                            "hidden text-13 tabular-nums sm:block",
                            highlighted ? "text-text" : "text-text-2",
                          )}
                        >
                          {formatDay(p.updatedAt)}
                        </time>
                        <ChevronDown
                          aria-hidden
                          size={16}
                          strokeWidth={1.5}
                          className={cn("shrink-0 text-text-2 xl:hidden", expanded && "rotate-180")}
                        />
                      </button>
                      {!split && expanded && <div className="py-4 xl:hidden">{preview}</div>}
                    </li>
                  );
                })}
              </ul>
              <Pagination
                label="Project pages"
                page={page}
                pageSize={PROJECTS_PAGE_SIZE}
                total={visible.length}
                onPage={setPage}
              />
              {split && preview}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
