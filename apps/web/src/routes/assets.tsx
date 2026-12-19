import { createFileRoute } from "@tanstack/react-router";
import { pageSearch } from "@/lib/use-page";
import { LibraryPage } from "@/features/library/library-page";

export const Route = createFileRoute("/assets")({
  validateSearch: pageSearch,
  component: LibraryPage,
});
