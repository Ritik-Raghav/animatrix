import { createFileRoute } from "@tanstack/react-router";
import { ClipPage } from "@/features/clips/clip-page";

export const Route = createFileRoute("/animation_/$clipId")({ component: ClipRoute });

function ClipRoute() {
  const { clipId } = Route.useParams();
  return <ClipPage clipId={clipId} />;
}
