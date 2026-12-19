import { jobPageSchema, STEPS, type JobListItem } from "@animatrix/shared";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Chip } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet } from "@/lib/api";
import { usePage } from "@/lib/use-page";
import { Pagination } from "@/components/pagination";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "failed", label: "Failed" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const PAGE_SIZE = 25;
const jobsQuery = (filter: Filter, page: number) =>
  queryOptions({
    queryKey: ["jobs", filter, page],
    queryFn: ({ signal }) =>
      apiGet(
        `/api/v1/jobs?${new URLSearchParams({
          ...(filter === "all" ? {} : { state: filter }),
          page: String(page),
          pageSize: String(PAGE_SIZE),
        }).toString()}`,
        jobPageSchema,
        { signal },
      ),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });

const KIND: Record<string, string> = {
  sample_pitch: "Pitch draft",
  pull_model: "Model download",
  check_model: "Model check",
  voice_preview: "Voice preview",
  clip_generate: "Animation",
  clip_render: "Animation render",
  speech: "Text to speech",
};
const LABEL = Object.fromEntries(STEPS.map((s) => [s.kind, s.label]));
const QUEUE: Record<JobListItem["queue"], string> = {
  system: "System",
  llm: "Writing",
  tts: "Voice",
  align: "Timing",
  render: "Rendering",
  media: "Audio and video",
};

const TONE = {
  queued: { tone: "neutral", label: "Queued" },
  running: { tone: "rough", label: "Running" },
  succeeded: { tone: "done", label: "Done" },
  failed: { tone: "key", label: "Failed" },
  cancelled: { tone: "neutral", label: "Cancelled" },
} as const;

function duration(job: JobListItem) {
  if (!job.startedAt) return "—";
  const end = job.finishedAt ? Date.parse(job.finishedAt) : Date.now();
  const s = Math.max(0, Math.round((end - Date.parse(job.startedAt)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Every job, newest first, updated live by the event stream (F23). */
export function JobList() {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = usePage();
  const jobs = useQuery(jobsQuery(filter, page));
  return (
    <section aria-labelledby="jobs-h" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="jobs-h" className="type-heading">
          Recent jobs
        </h2>
        <Segmented
          label="Show"
          value={filter}
          onValueChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={FILTERS}
        />
      </div>
      {jobs.isPending ? (
        <Skeleton className="h-40" aria-label="Loading jobs" />
      ) : jobs.isError ? (
        <p role="alert" className="text-14 text-red">
          Jobs didn't load. {jobs.error.message}
        </p>
      ) : jobs.data.jobs.length === 0 ? (
        <EmptyState
          title={filter === "all" ? "No jobs yet" : `No ${filter} jobs`}
          description="When a step runs, its job appears here with its state and how long it took."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Jobs"
          className="overflow-x-auto border-y border-rule"
        >
          <table className="w-full min-w-[36rem] text-13">
            <thead>
              <tr className="text-left type-meta text-text-2">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Job
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  State
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Started
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Took
                </th>
              </tr>
            </thead>
            <tbody>
              {jobs.data.jobs.map((job) => (
                <tr key={job.id} className="border-t border-rule align-top">
                  <td className="py-2.5 pr-4">
                    {job.project && job.step ? (
                      <Link
                        to="/projects/$projectId"
                        params={{ projectId: job.project.id }}
                        search={{ step: job.step }}
                        className="font-medium text-text underline-offset-4 hover:underline"
                      >
                        {job.project.title}
                      </Link>
                    ) : job.speech ? (
                      <Link
                        to="/speech/$speechId"
                        params={{ speechId: job.speech.id }}
                        className="font-medium text-text underline-offset-4 hover:underline"
                      >
                        {job.speech.title}
                      </Link>
                    ) : job.clip ? (
                      <Link
                        to="/animation/$clipId"
                        params={{ clipId: job.clip.id }}
                        className="font-medium text-text underline-offset-4 hover:underline"
                      >
                        {job.clip.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{KIND[job.kind] ?? job.kind}</span>
                    )}
                    <span className="block text-text-2">
                      {job.step
                        ? LABEL[job.step]
                        : job.clip || job.speech
                          ? KIND[job.kind]
                          : QUEUE[job.queue]}
                    </span>
                    {job.state === "running" && (
                      <span className="mt-0.5 block tabular-nums text-text">
                        {job.phase ? `${job.phase}, ` : ""}
                        {job.progress}% done
                      </span>
                    )}
                    {job.state === "failed" && job.error && (
                      <span className="mt-0.5 block max-w-[52ch] text-text">
                        {job.error.message}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4">
                    <Chip tone={TONE[job.state].tone}>{TONE[job.state].label}</Chip>
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums text-text-2">{when(job.createdAt)}</td>
                  <td className="py-2.5 text-right tabular-nums text-text-2">{duration(job)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {jobs.data && (
        <Pagination
          label="Job pages"
          page={page}
          pageSize={PAGE_SIZE}
          total={jobs.data.total}
          onPage={setPage}
        />
      )}
    </section>
  );
}
