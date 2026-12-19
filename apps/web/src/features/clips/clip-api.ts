import {
  clipListSchema,
  clipViewSchema,
  type ClipQuality,
  type ClipView,
  type CreateClipBody,
  type GenerateClipBody,
  deletedSchema,
} from "@animatrix/shared";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "@/lib/api";

const W = "/api/v1/workspaces/current/clips";

export const clipKeys = {
  all: ["clips"] as const,
  /** Every page of the list (invalidating this refreshes them all). */
  lists: ["clips", "list"] as const,
  one: (id: string) => ["clips", id] as const,
};

export const LIST_PAGE_SIZE = 20;
export const clipsQuery = (page = 1) =>
  queryOptions({
    queryKey: [...clipKeys.lists, page],
    queryFn: ({ signal }) =>
      apiGet(`${W}?page=${page}&pageSize=${LIST_PAGE_SIZE}`, clipListSchema, { signal }),
    placeholderData: keepPreviousData,
  });

export const clipQuery = (id: string) =>
  queryOptions({
    queryKey: clipKeys.one(id),
    queryFn: ({ signal }) => apiGet(`${W}/${id}`, clipViewSchema, { signal }),
    retry: (count, err) => count < 2 && !(err instanceof Error && /No animation/.test(err.message)),
  });

/** A write returns the clip: put it in the cache, then refresh the list and Jobs. */
function useSaved() {
  const client = useQueryClient();
  return (clip?: ClipView) => {
    if (clip) client.setQueryData(clipKeys.one(clip.id), clip);
    return Promise.all([
      client.invalidateQueries({ queryKey: clipKeys.lists }),
      client.invalidateQueries({ queryKey: ["jobs"] }),
    ]);
  };
}

export function useCreateClip() {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: CreateClipBody) => apiSend("POST", W, clipViewSchema, body),
    onSuccess: saved,
  });
}

export function useGenerateClip(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: GenerateClipBody) =>
      apiSend("POST", `${W}/${id}/generate`, clipViewSchema, body),
    onSuccess: saved,
  });
}

export function useRenderClip(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: (quality: ClipQuality) =>
      apiSend("POST", `${W}/${id}/render`, clipViewSchema, { quality }),
    onSuccess: saved,
  });
}

export function useCancelClip(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: () => apiSend("POST", `${W}/${id}/cancel`, clipViewSchema),
    onSuccess: saved,
  });
}

export function useDeleteClip(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend("DELETE", `${W}/${id}`, deletedSchema),
    onSuccess: () => {
      client.removeQueries({ queryKey: clipKeys.one(id) });
      return client.invalidateQueries({ queryKey: clipKeys.lists });
    },
  });
}
