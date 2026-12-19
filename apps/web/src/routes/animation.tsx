import { createFileRoute } from "@tanstack/react-router";
import { pageSearch } from "@/lib/use-page";
import { ClipsPage } from "@/features/clips/clips-page";

export const Route = createFileRoute("/animation")({
  validateSearch: pageSearch,
  component: ClipsPage,
});
