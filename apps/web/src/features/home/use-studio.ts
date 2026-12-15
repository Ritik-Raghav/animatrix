import { queryOptions, useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { sampleStudioService } from "./sample-studio-service";
import type { StudioService, StudioChange } from "./studio-service";
import type { DraftRequest } from "./types";

/** The service Home uses. Swap for the API client when the projects API exists. */
export const studioService: StudioService = sampleStudioService;

export const studioOverviewQuery = queryOptions({
  queryKey: ["studio", "overview"],
  queryFn: () => studioService.getOverview(),
  staleTime: 60_000,
});

export function useStudioOverview() {
  return useQuery(studioOverviewQuery);
}

export function useDraft() {
  return useMutation({ mutationFn: (request: DraftRequest) => studioService.draft(request) });
}

export function useStudioChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: StudioChange) => studioService.update(change),
    onSuccess: (data) => client.setQueryData(studioOverviewQuery.queryKey, data),
    onError: () => void client.invalidateQueries({ queryKey: studioOverviewQuery.queryKey }),
  });
}
