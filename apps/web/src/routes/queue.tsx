import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/queue")({ component: QueuePage });

function QueuePage() {
  return (
    <Page>
      <PageHeader
        title="Topic queue"
        description="Ideas waiting for their turn, in the order you'll make them."
      />
      <EmptyState
        title="Reordering arrives with the queue screen"
        description="You'll drag topics into order here and start a project from the top. Home shows your current queue as sample data."
        note="The topic queue screen follows the project library."
      />
    </Page>
  );
}
