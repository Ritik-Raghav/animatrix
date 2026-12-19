import { deletedSchema, diskViewSchema, type DiskItem } from "@animatrix/shared";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "@/lib/api";

const W = "/api/v1/workspaces/current";
export const STORAGE_PAGE_SIZE = 20;

export const storageQuery = (page: number) =>
  queryOptions({
    queryKey: ["storage", page],
    queryFn: ({ signal }) =>
      apiGet(`${W}/storage?page=${page}&pageSize=${STORAGE_PAGE_SIZE}`, diskViewSchema, { signal }),
    placeholderData: keepPreviousData,
  });

const ENDPOINT: Record<DiskItem["kind"], string> = {
  project: "projects",
  animation: "clips",
  speech: "speech",
};

/** Deletes a project, animation or speech with its files, then refreshes every list it was on. */
export function useDeleteItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (item: DiskItem) =>
      apiSend("DELETE", `${W}/${ENDPOINT[item.kind]}/${item.id}`, deletedSchema),
    onSuccess: () =>
      Promise.all(
        [["storage"], ["studio"], ["clips"], ["speech"], ["library"]].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Removes the leftovers: folders of deleted items and files of removed Library sounds. */
export function useCleanUp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend("POST", `${W}/storage/clean`, deletedSchema, {}),
    onSuccess: () =>
      Promise.all(
        [["storage"], ["library"]].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });
}
