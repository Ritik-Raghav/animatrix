import { useQuery } from "@tanstack/react-query";
import { jobsQuery } from "@/features/jobs/jobs-api";
import { pageData } from "@/lib/route-data";
import { createFileRoute } from "@tanstack/react-router";
import { pageSearch } from "@/lib/use-page";
import { Page, PageHeader } from "@/components/page";
import { JobList } from "@/features/jobs/job-list";
import { StatusDot } from "@/components/status/status-dot";
import { SystemHealthList } from "@/components/status/system-health";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { systemStatusQuery } from "@/lib/system-status";

export const Route = createFileRoute("/jobs")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) =>
    pageData(context.queryClient, jobsQuery("all", deps.page), systemStatusQuery),
  component: JobsPage,
});

function since(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.round(minutes / 60)} h`;
}

function JobsPage() {
  const { data, isPending, isError } = useQuery(systemStatusQuery);

  return (
    <Page>
      <PageHeader
        title="Jobs"
        description="Drafting, voice, alignment and renders run in the background. Follow them here."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-12">
          <JobList />
          <section aria-labelledby="workers-h" className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 id="workers-h" className="type-heading">
                Workers
              </h2>
              {data && (
                <Chip tone={data.workers.length > 0 ? "done" : "waiting"}>
                  {data.workers.length} online
                </Chip>
              )}
            </div>
            {isPending ? (
              <Skeleton className="h-12" />
            ) : isError ? (
              <p className="text-14 text-red">Can't reach the API, so worker status is unknown.</p>
            ) : data.workers.length === 0 ? (
              <p className="text-14 text-text-2">
                No workers are running. Start one with{" "}
                <code className="font-mono text-13 text-text">bun run dev</code>.
              </p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Workers"
                className="relative overflow-x-auto border-y border-rule"
              >
                <table className="w-full min-w-[34rem] text-13">
                  <thead>
                    <tr className="text-left type-meta text-text-2">
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Worker
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Host
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Queues
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-medium">
                        Up for
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        <span className="sr-only">Status</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.workers.map((w) => (
                      <tr key={w.id} className="border-t border-rule">
                        <td className="py-2.5 pr-4">
                          <code className="font-mono text-12 text-text">{w.id}</code>
                        </td>
                        <td className="py-2.5 pr-4 text-text-2">
                          {w.hostname}, process {w.pid}
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className="flex flex-wrap gap-1">
                            {w.queues.map((q) => (
                              <Chip key={q}>{q}</Chip>
                            ))}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums text-text-2">
                          {since(w.startedAt)}
                        </td>
                        <td className="py-2.5 text-right">
                          <StatusDot status="up" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <section aria-labelledby="services-h">
          <h2 id="services-h" className="mb-3 type-heading">
            Services
          </h2>
          <SystemHealthList />
        </section>
      </div>
    </Page>
  );
}
