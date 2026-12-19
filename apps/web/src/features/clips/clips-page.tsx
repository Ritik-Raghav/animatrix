import type { ClipView } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/page";
import { Pagination } from "@/components/pagination";
import { usePage } from "@/lib/use-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { LIST_PAGE_SIZE, clipsQuery, useCreateClip } from "./clip-api";
import { ClipComposer } from "./clip-composer";
import { clipStatus, lengthLabel, shapeLabel, TONE_CLASS } from "./clip-status";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function ClipRow({ clip }: { clip: ClipView }) {
  const status = clipStatus(clip);
  return (
    <li>
      <Link
        to="/animation/$clipId"
        params={{ clipId: clip.id }}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-0.5 py-3 hover:bg-panel-2 focus-visible:bg-panel-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_4.5rem] sm:px-2"
      >
        <span className="truncate text-14 font-medium">{clip.title}</span>
        <span className="text-13 tabular-nums text-text-2 max-sm:col-start-1 max-sm:row-start-2">
          {lengthLabel(clip.seconds)}, {shapeLabel(clip.format).toLowerCase()}
        </span>
        <span
          className={cn(
            "text-13 tabular-nums max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right",
            TONE_CLASS[status.tone],
          )}
        >
          {status.label}
        </span>
        <span className="text-right text-13 tabular-nums text-text-2 max-sm:col-start-2 max-sm:row-start-2">
          {DAY.format(new Date(clip.updatedAt))}
        </span>
      </Link>
    </li>
  );
}

/** Animation on its own: write a script, pick a length and a shape, generate, then render. */
export function ClipsPage() {
  const [page, setPage] = usePage();
  const clips = useQuery(clipsQuery(page));
  const create = useCreateClip();
  const navigate = useNavigate();
  return (
    <Page className="max-w-[1024px]">
      <PageHeader
        title="Animation"
        description="Write a script, choose how long it runs and its shape. The animator draws it in Remotion with the studio's kit and checks; render it when the preview looks right."
      />
      <ClipComposer
        initial={{ script: "", seconds: 30, format: "explainer" }}
        submitLabel="Generate"
        busy={create.isPending}
        error={create.error?.message ?? null}
        onSubmit={({ script, seconds, format }) =>
          create.mutate(
            { script, seconds, format },
            {
              onSuccess: (clip) =>
                void navigate({ to: "/animation/$clipId", params: { clipId: clip.id } }),
            },
          )
        }
      />

      <section aria-labelledby="clips-heading" className="mt-10">
        <h2 id="clips-heading" className="mb-2 type-heading">
          Your animations
        </h2>
        {clips.isError ? (
          <div role="alert" className="grid justify-items-start gap-3 py-2">
            <p className="text-14 text-text-2">{clips.error.message}</p>
            <Button onClick={() => void clips.refetch()}>Try again</Button>
          </div>
        ) : !clips.data ? (
          <div className="grid gap-2" aria-busy="true" aria-label="Loading animations">
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
          </div>
        ) : clips.data.clips.length ? (
          <ul className="divide-y divide-rule border-y border-rule">
            {clips.data.clips.map((clip) => (
              <ClipRow key={clip.id} clip={clip} />
            ))}
          </ul>
        ) : (
          <p className="border-y border-rule py-4 text-14 text-text-2">
            Nothing yet. Your first animation appears here once you generate it.
          </p>
        )}
        {clips.data && (
          <Pagination
            label="Animation pages"
            page={page}
            pageSize={LIST_PAGE_SIZE}
            total={clips.data.total}
            onPage={setPage}
          />
        )}
      </section>
    </Page>
  );
}
