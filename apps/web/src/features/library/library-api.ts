import { libraryViewSchema, type AddSoundQuery } from "@animatrix/shared";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend, apiUpload } from "@/lib/api";

const W = "/api/v1/workspaces/current/library";

export const LIBRARY_PAGE_SIZE = 50;

/** One page of the library, searched and filtered by the API. */
export const libraryQuery = (query: { page: number; q: string; type: string; licence: string }) =>
  queryOptions({
    queryKey: ["library", query],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(query.page), pageSize: String(LIBRARY_PAGE_SIZE) }); // prettier-ignore
      if (query.q) params.set("q", query.q);
      if (query.type !== "all") params.set("type", query.type);
      if (query.licence) params.set("licence", query.licence);
      return apiGet(`${W}?${params.toString()}`, libraryViewSchema, { signal });
    },
    placeholderData: keepPreviousData,
  });

export function useAddSound() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ file, ...query }: AddSoundQuery & { file: File }) => {
      if (file.size > 200_000_000) throw Error("Choose a sound up to 200 MB.");
      const params = new URLSearchParams(
        Object.entries(query).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
      );
      return apiUpload(`${W}/sounds?${params.toString()}`, file, libraryViewSchema);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["library"] }),
  });
}

export function useRemoveSound() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiSend("DELETE", `${W}/sounds/${id}`, libraryViewSchema),
    onSuccess: () => client.invalidateQueries({ queryKey: ["library"] }),
  });
}
