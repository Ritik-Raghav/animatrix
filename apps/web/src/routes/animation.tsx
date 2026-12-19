import { createFileRoute } from "@tanstack/react-router";
import { clipsQuery } from "@/features/clips/clip-api";
import { pageData } from "@/lib/route-data";
import { pageSearch } from "@/lib/use-page";
import { ClipsPage } from "@/features/clips/clips-page";

export const Route = createFileRoute("/animation")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) => pageData(context.queryClient, clipsQuery(deps.page)),
  component: ClipsPage,
});
