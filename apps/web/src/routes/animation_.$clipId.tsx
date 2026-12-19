import { createFileRoute } from "@tanstack/react-router";
import { clipQuery } from "@/features/clips/clip-api";
import { pageData } from "@/lib/route-data";
import { ClipPage } from "@/features/clips/clip-page";

export const Route = createFileRoute("/animation_/$clipId")({
  loader: ({ context, params }) => pageData(context.queryClient, clipQuery(params.clipId)),
  component: ClipRoute,
});

function ClipRoute() {
  const { clipId } = Route.useParams();
  return <ClipPage clipId={clipId} />;
}
