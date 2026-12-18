import { createFileRoute } from "@tanstack/react-router";
import { SpeechesPage } from "@/features/speech/speeches-page";

export const Route = createFileRoute("/speech")({ component: SpeechesPage });
