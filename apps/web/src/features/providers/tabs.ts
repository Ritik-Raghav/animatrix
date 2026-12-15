export const PROVIDER_TABS = ["steps", "connections", "computer", "voice"] as const;
export type ProviderTab = (typeof PROVIDER_TABS)[number];
