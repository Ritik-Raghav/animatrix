import { createFileRoute } from "@tanstack/react-router";
import { storageQuery } from "@/features/storage/storage-api";
import { pageData } from "@/lib/route-data";
import { StoragePage } from "@/features/storage/storage-page";
import { pageSearch } from "@/lib/use-page";

export const Route = createFileRoute("/storage")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) => pageData(context.queryClient, storageQuery(deps.page)),
  component: StoragePage,
});
