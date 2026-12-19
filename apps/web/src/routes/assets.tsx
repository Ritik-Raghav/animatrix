import { createFileRoute } from "@tanstack/react-router";
import { libraryQuery } from "@/features/library/library-api";
import { pageData } from "@/lib/route-data";
import { pageSearch } from "@/lib/use-page";
import { LibraryPage } from "@/features/library/library-page";

export const Route = createFileRoute("/assets")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) =>
    pageData(
      context.queryClient,
      libraryQuery({ page: deps.page, q: "", type: "all", licence: "" }),
    ),
  component: LibraryPage,
});
