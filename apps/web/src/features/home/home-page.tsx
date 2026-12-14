import { useRef, useState } from "react";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/lib/use-page-title";
import { ActivityLog } from "./components/activity-log";
import { CheckpointList } from "./components/checkpoint-list";
import { Composer } from "./components/composer";
import { ProductionReel } from "./components/production-reel";
import { TemplateStrip } from "./components/template-strip";
import { TopicQueue } from "./components/topic-queue";
import type { QueuedTopic } from "./types";
import { useStudioOverview } from "./use-studio";

/** Video 4 is in production; the queue starts at video 5. */
const FIRST_QUEUED_VIDEO = 5;

export function HomePage() {
  usePageTitle("Home");
  const overview = useStudioOverview();
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const takeTopic = (topic: QueuedTopic) => {
    setDraft(`${topic.title}. ${topic.hook}`);
    composerRef.current?.focus();
    composerRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <Page className="grid grid-cols-[minmax(0,1fr)] gap-12 xl:gap-14">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-12">
        <section aria-labelledby="home-h" className="min-w-0">
          <h1 id="home-h" className="type-display max-w-[16ch]">
            What's the next video about?
          </h1>
          <p className="mt-3 max-w-[56ch] text-16 text-text-2">
            Describe a topic or paste a script. Animatrix drafts each step, and you approve it
            before the next one starts.
          </p>
          <div className="mt-8">
            <Composer value={draft} onChange={setDraft} inputRef={composerRef} />
          </div>
        </section>
        <div className="xl:pt-2">
          {overview.data ? (
            <CheckpointList checkpoints={overview.data.checkpoints} />
          ) : (
            <SidebarSkeleton />
          )}
        </div>
      </div>

      {overview.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 border-y border-rule py-6">
          <p className="type-heading">Your projects didn't load</p>
          <p className="text-14 text-text-2">{overview.error.message}</p>
          <Button onClick={() => void overview.refetch()}>Try again</Button>
        </div>
      ) : overview.data ? (
        <>
          <ProductionReel projects={overview.data.projects} isSample={overview.data.isSample} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-12 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <TopicQueue
              queue={overview.data.queue}
              firstVideoNumber={FIRST_QUEUED_VIDEO}
              onUse={takeTopic}
            />
            <ActivityLog events={overview.data.activity} />
          </div>
          <TemplateStrip templates={overview.data.templates} />
        </>
      ) : (
        <ReelSkeleton />
      )}
    </Page>
  );
}

function SidebarSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading checkpoints">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </div>
  );
}

function ReelSkeleton() {
  return (
    <div
      className="grid grid-cols-2 gap-4 xl:grid-cols-4"
      aria-busy="true"
      aria-label="Loading projects"
    >
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="grid gap-3">
          <Skeleton className="aspect-video" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}
