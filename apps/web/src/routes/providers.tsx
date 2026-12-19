import { createFileRoute } from "@tanstack/react-router";
import {
  localQuery,
  providersQuery,
  registryQuery,
  stageModelsQuery,
} from "@/features/providers/api";
import { ttsProvidersQuery, voiceSetupQuery } from "@/features/providers/voice-api";
import { pageData } from "@/lib/route-data";
import { ProvidersPage } from "@/features/providers/providers-page";
import { PROVIDER_TABS, type ProviderTab } from "@/features/providers/tabs";

export const Route = createFileRoute("/providers")({
  loader: ({ context }) =>
    pageData(context.queryClient, registryQuery, providersQuery, stageModelsQuery, localQuery, ttsProvidersQuery, voiceSetupQuery), // prettier-ignore
  component: ProvidersPage,
  validateSearch: (search: Record<string, unknown>): { tab?: ProviderTab } =>
    PROVIDER_TABS.includes(search.tab as ProviderTab) ? { tab: search.tab as ProviderTab } : {},
});
