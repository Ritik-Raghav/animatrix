import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/projects")({ component: ProjectsPage });

function ProjectsPage() {
  return (
    <Page>
      <PageHeader title="Projects" description="Every video, from pitch to publishing kit." />
      <EmptyState
        title="Your project library is next"
        description="Each project will appear here with its frame, its place in the pipeline and what's waiting for you. Home shows your current projects as sample data until then."
        note="The project library is built after the Home screen is approved."
      />
    </Page>
  );
}
