import { createFileRoute } from "@tanstack/react-router";
import { speechQuery } from "@/features/speech/speech-api";
import { pageData } from "@/lib/route-data";
import { SpeechPage } from "@/features/speech/speech-page";

export const Route = createFileRoute("/speech_/$speechId")({
  loader: ({ context, params }) => pageData(context.queryClient, speechQuery(params.speechId)),
  component: SpeechRoute,
});

function SpeechRoute() {
  const { speechId } = Route.useParams();
  return <SpeechPage speechId={speechId} />;
}
