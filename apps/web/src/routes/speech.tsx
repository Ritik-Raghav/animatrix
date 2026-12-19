import { createFileRoute } from "@tanstack/react-router";
import { speechesQuery } from "@/features/speech/speech-api";
import { pageData } from "@/lib/route-data";
import { pageSearch } from "@/lib/use-page";
import { SpeechesPage } from "@/features/speech/speeches-page";

export const Route = createFileRoute("/speech")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) => pageData(context.queryClient, speechesQuery(deps.page)),
  component: SpeechesPage,
});
