import { createFileRoute } from "@tanstack/react-router";
import { ProvidersPage } from "@/features/providers/providers-page";
import { PROVIDER_TABS, type ProviderTab } from "@/features/providers/tabs";

export const Route = createFileRoute("/providers")({
  component: ProvidersPage,
  validateSearch: (search: Record<string, unknown>): { tab?: ProviderTab } =>
    PROVIDER_TABS.includes(search.tab as ProviderTab) ? { tab: search.tab as ProviderTab } : {},
});
