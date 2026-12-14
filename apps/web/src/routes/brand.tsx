import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/brand")({ component: BrandPage });

function BrandPage() {
  return (
    <Page>
      <PageHeader
        title="Brand kit"
        description="How every video, thumbnail and Short looks and sounds."
      />
      <EmptyState
        title="No brand kit yet"
        description="Your logo, colours, fonts, title card and end screen, applied to every video automatically."
        note="The brand kit arrives with workspaces in milestone M1."
      />
    </Page>
  );
}
