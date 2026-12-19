import { createFileRoute } from "@tanstack/react-router";
import { pageSearch } from "@/lib/use-page";
import { SpeechesPage } from "@/features/speech/speeches-page";

export const Route = createFileRoute("/speech")({
  validateSearch: pageSearch,
  component: SpeechesPage,
});
