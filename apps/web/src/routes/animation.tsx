import { createFileRoute } from "@tanstack/react-router";
import { ClipsPage } from "@/features/clips/clips-page";

export const Route = createFileRoute("/animation")({ component: ClipsPage });
