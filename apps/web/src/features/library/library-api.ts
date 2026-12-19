import { libraryViewSchema, type AddSoundQuery } from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend, apiUpload } from "@/lib/api";

const W = "/api/v1/workspaces/current/library";

export const libraryQuery = queryOptions({
  queryKey: ["library"],
  queryFn: ({ signal }) => apiGet(W, libraryViewSchema, { signal }).then((v) => v.items),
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
    onSuccess: (view) => client.setQueryData(libraryQuery.queryKey, view.items),
  });
}

export function useRemoveSound() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiSend("DELETE", `${W}/sounds/${id}`, libraryViewSchema),
    onSuccess: (view) => client.setQueryData(libraryQuery.queryKey, view.items),
  });
}
