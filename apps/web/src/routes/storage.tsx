import { createFileRoute } from "@tanstack/react-router";
import { StoragePage } from "@/features/storage/storage-page";
import { pageSearch } from "@/lib/use-page";

export const Route = createFileRoute("/storage")({
  validateSearch: pageSearch,
  component: StoragePage,
});
