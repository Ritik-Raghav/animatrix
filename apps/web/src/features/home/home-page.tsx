import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/lib/use-page-title";
import { CheckpointList } from "./components/checkpoint-list";
import { Composer } from "./components/composer";
import { ProductionReel } from "./components/production-reel";
import { StudioDialog, type Detail } from "./components/studio-dialog";
import { UpNext } from "./components/up-next";
import { useHomeDraft } from "./use-home-draft";
import { FIRST_QUEUED_VIDEO } from "./sample-studio-service";
import { useStudioOverview } from "./use-studio";

/**
 * Home is one column, read top to bottom: start a video, then what needs you, what's in
 * production and what's next. Managing the queue, activity and templates live elsewhere
 * (DESIGN.md section 5).
 */
export function HomePage() {
  usePageTitle("Home");
  const overview = useStudioOverview();
  const { draft, update, takeTopic } = useHomeDraft();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [detail, open] = useState<Detail | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const waiting = useRef<HTMLDivElement>(null);
  function show(value: Detail) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open(value);
  }
  const showProject = (id: string) => show({ kind: "project", id });
  function focusComposer() {
    composerRef.current?.focus({ preventScroll: true });
    composerRef.current?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  // A topic sent from the queue screen arrives with focus in the composer, once.
  const router = useRouter();
  const arrivedWithTopic = useRouterState({ select: (s) => s.location.state.focusComposer });
  useEffect(() => {
    if (!arrivedWithTopic) return;
    composerRef.current?.focus();
    const { state, href } = router.state.location;
    router.history.replace(href, { ...state, focusComposer: false });
  }, [arrivedWithTopic, router]);

  return (
    <Page className="grid max-w-[1024px] grid-cols-[minmax(0,1fr)] gap-14 md:pt-16 xl:gap-16">
      <section aria-labelledby="home-h" className="min-w-0">
        <h1 id="home-h" className="type-display text-balance">
          What's the next video about?
        </h1>
        <p className="mt-3 max-w-[56ch] text-16 text-text-2">
          Start with a question or paste a script. You approve each step.
        </p>
        <div className="mt-8">
          <Composer
            mode={draft.mode}
            format={draft.format}
            setFormat={(format) => update({ format })}
            setMode={(mode) => update({ mode })}
            template={draft.template}
            templates={overview.data?.templates ?? []}
            setTemplate={(template) => update({ template })}
            value={draft[draft.mode]}
            onChange={(text) => update({ [draft.mode]: text })}
            inputRef={composerRef}
          />
        </div>
      </section>

      {overview.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 border-t border-rule py-6">
          <p className="text-16 font-semibold">Your projects didn't load</p>
          <p className="text-14 text-text-2">{overview.error.message}</p>
          <Button onClick={() => void overview.refetch()}>Try again</Button>
        </div>
      ) : overview.data ? (
        <>
          <div ref={waiting}>
            <CheckpointList
              latest={overview.data.activity.find((event) => event.decisionId)}
              onReview={(item) => show({ kind: "checkpoint", item })}
              checkpoints={overview.data.checkpoints}
            />
          </div>
          <ProductionReel
            onProject={showProject}
            projects={overview.data.projects}
            isSample={overview.data.isSample}
          />
          <UpNext
            queue={overview.data.queue}
            firstVideoNumber={FIRST_QUEUED_VIDEO}
            onUse={(topic) => {
              takeTopic(topic);
              focusComposer();
            }}
          />
          {detail && (
            <StudioDialog
              detail={detail}
              data={overview.data}
              open={open}
              restore={() => {
                open(null);
                if (trigger.current?.isConnected) trigger.current.focus();
                else waiting.current?.querySelector("button")?.focus();
              }}
            />
          )}
        </>
      ) : (
        <HomeSkeleton />
      )}
    </Page>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid gap-14" aria-busy="true" aria-label="Loading projects">
      <div className="grid gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
      <div className="grid grid-cols-2 gap-5 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-3">
            <Skeleton className="aspect-video" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
