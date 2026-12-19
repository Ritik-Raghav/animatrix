import { queryOptions, useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { storage } from "@/lib/storage";
import { apiStudioService } from "./api-studio-service";
import { sampleStudioService } from "./sample-studio-service";
import type { StudioService, StudioChange } from "./studio-service";

/** Set to "sample" to run the screens on the sample data (unit and screen tests). */
export const STUDIO_SOURCE_KEY = "animatrix:studio-source";

/** Home, Projects and the Topic queue read the projects API (M3a). */
export const studioService: StudioService =
  import.meta.env.MODE === "test" || storage.get(STUDIO_SOURCE_KEY) === "sample"
    ? sampleStudioService
    : apiStudioService();

export const studioOverviewQuery = queryOptions({
  queryKey: ["studio", "overview"],
  queryFn: () => studioService.getOverview(),
  staleTime: 30_000,
});

export function useStudioOverview() {
  return useQuery(studioOverviewQuery);
}

export function useStudioChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: StudioChange) => studioService.update(change),
    onSuccess: (data) => {
      client.setQueryData(studioOverviewQuery.queryKey, data);
      // A decision changes where a project stands on the Projects page too.
      void client.invalidateQueries({ queryKey: ["studio", "projects"] });
    },
    onError: () => void client.invalidateQueries({ queryKey: studioOverviewQuery.queryKey }),
  });
}
