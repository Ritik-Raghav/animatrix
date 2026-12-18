import { createFileRoute } from "@tanstack/react-router";
import { SpeechPage } from "@/features/speech/speech-page";

export const Route = createFileRoute("/speech_/$speechId")({ component: SpeechRoute });

function SpeechRoute() {
  const { speechId } = Route.useParams();
  return <SpeechPage speechId={speechId} />;
}
