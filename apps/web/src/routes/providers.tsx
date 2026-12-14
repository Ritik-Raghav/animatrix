import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader } from "@/components/page";

export const Route = createFileRoute("/providers")({ component: ProvidersPage });

function ProvidersPage() {
  return (
    <Page>
      <PageHeader
        title="AI providers"
        description="The models that write and the voices that narrate."
      />
      <EmptyState
        title="No providers connected"
        description="Connect Claude, OpenAI or Gemini with an API key, or run models locally with Ollama or LM Studio. Keys are encrypted and never shown again."
        note="Provider setup arrives in milestone M2."
      />
    </Page>
  );
}
