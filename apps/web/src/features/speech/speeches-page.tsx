import type { SpeechView } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/page";
import { Pagination } from "@/components/pagination";
import { usePage } from "@/lib/use-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { LIST_PAGE_SIZE, speechesQuery, useCreateSpeech } from "./speech-api";
import { SpeechComposer } from "./speech-composer";
import { clock, speechStatus, TONE_CLASS } from "./speech-status";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function SpeechRow({ speech }: { speech: SpeechView }) {
  const status = speechStatus(speech);
  return (
    <li>
      <Link
        to="/speech/$speechId"
        params={{ speechId: speech.id }}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-0.5 py-3 hover:bg-panel-2 focus-visible:bg-panel-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_4.5rem] sm:px-2"
      >
        <span className="truncate text-14 font-medium">{speech.title}</span>
        <span className="text-13 tabular-nums text-text-2 max-sm:col-start-1 max-sm:row-start-2">
          {speech.audio
            ? `${clock(speech.audio.duration)}, ${speech.voiceName}`
            : `${speech.lines.length} ${speech.lines.length === 1 ? "line" : "lines"}`}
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
          {DAY.format(new Date(speech.updatedAt))}
        </span>
      </Link>
    </li>
  );
}

/** Text to speech on its own: paste text, voice it with step 3's takes and checks, download. */
export function SpeechesPage() {
  const [page, setPage] = usePage();
  const speeches = useQuery(speechesQuery(page));
  const create = useCreateSpeech();
  const navigate = useNavigate();
  return (
    <Page className="max-w-[1024px]">
      <PageHeader
        title="Text to speech"
        description="Paste text and your default voice reads it. Every paragraph gets several takes, checked for accuracy, pace and drawl; the best are kept and mastered to the narration level."
      />
      <SpeechComposer
        label="New speech"
        initial={{ text: "", pace: "explainer", takes: 3 }}
        submitLabel="Generate"
        busy={create.isPending}
        error={create.error?.message ?? null}
        onSubmit={(draft) =>
          create.mutate(draft, {
            onSuccess: (speech) =>
              void navigate({ to: "/speech/$speechId", params: { speechId: speech.id } }),
          })
        }
      />

      <section aria-labelledby="speeches-heading" className="mt-10">
        <h2 id="speeches-heading" className="mb-2 type-heading">
          Your speeches
        </h2>
        {speeches.isError ? (
          <div role="alert" className="grid justify-items-start gap-3 py-2">
            <p className="text-14 text-text-2">{speeches.error.message}</p>
            <Button onClick={() => void speeches.refetch()}>Try again</Button>
          </div>
        ) : !speeches.data ? (
          <div className="grid gap-2" aria-busy="true" aria-label="Loading speeches">
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
          </div>
        ) : speeches.data.speeches.length ? (
          <ul className="divide-y divide-rule border-y border-rule">
            {speeches.data.speeches.map((speech) => (
              <SpeechRow key={speech.id} speech={speech} />
            ))}
          </ul>
        ) : (
          <p className="border-y border-rule py-4 text-14 text-text-2">
            Nothing yet. Your first speech appears here once you generate it.
          </p>
        )}
        {speeches.data && (
          <Pagination
            label="Speech pages"
            page={page}
            pageSize={LIST_PAGE_SIZE}
            total={speeches.data.total}
            onPage={setPage}
          />
        )}
      </section>
    </Page>
  );
}
