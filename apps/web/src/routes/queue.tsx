import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { studioOverviewQuery } from "@/features/home/use-studio";
import { pageData } from "@/lib/route-data";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TopicQueue } from "@/features/home/components/topic-queue";
import { FIRST_QUEUED_VIDEO } from "@/features/home/sample-studio-service";
import { useHomeDraft } from "@/features/home/use-home-draft";
import { useStudioOverview } from "@/features/home/use-studio";

export const Route = createFileRoute("/queue")({
  loader: ({ context }) => pageData(context.queryClient, studioOverviewQuery),
  component: QueuePage,
});

function QueuePage() {
  const overview = useStudioOverview();
  const { takeTopic } = useHomeDraft();
  const navigate = useNavigate();
  return (
    <Page className="max-w-[1024px]">
      <PageHeader
        title="Topic queue"
        description="Ideas waiting for their turn, in the order you'll make them. Drag a frame or use the arrows to reorder."
      />
      {overview.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 py-2">
          <p className="text-16 font-semibold">The queue didn't load</p>
          <p className="text-14 text-text-2">{overview.error.message}</p>
          <Button onClick={() => void overview.refetch()}>Try again</Button>
        </div>
      ) : overview.data ? (
        <TopicQueue
          queue={overview.data.queue}
          firstVideoNumber={FIRST_QUEUED_VIDEO}
          isSample={overview.data.isSample}
          onUse={(topic) => {
            takeTopic(topic);
            void navigate({ to: "/", state: { focusComposer: true } });
          }}
        />
      ) : (
        <div className="grid gap-3" aria-busy="true" aria-label="Loading the queue">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
    </Page>
  );
}
