import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/assets")({ component: AssetsPage });

function AssetsPage() {
  return (
    <Page>
      <PageHeader
        title="Library"
        description="Images, video, music, sound effects and voice takes, each with its licence."
      />
      <EmptyState
        title="Nothing in the library yet"
        description="Uploads, licensed music and sound effects, voice takes and renders will collect here, with where each one is used."
        note="The library arrives with file storage in milestone M5."
      />
    </Page>
  );
}
