import { createFileRoute } from "@tanstack/react-router";
import { studioOverviewQuery } from "@/features/home/use-studio";
import { pageData } from "@/lib/route-data";
import { HomePage } from "@/features/home/home-page";

export const Route = createFileRoute("/")({
  loader: ({ context }) => pageData(context.queryClient, studioOverviewQuery),
  component: HomePage,
});
