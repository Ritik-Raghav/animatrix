import {
  speechListSchema,
  speechViewSchema,
  type CreateSpeechBody,
  type GenerateSpeechBody,
  type SpeechView,
  deletedSchema,
} from "@animatrix/shared";
import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiSend } from "@/lib/api";

const W = "/api/v1/workspaces/current/speech";

export const speechKeys = {
  all: ["speech"] as const,
  /** Every page of the list (invalidating this refreshes them all). */
  lists: ["speech", "list"] as const,
  one: (id: string) => ["speech", id] as const,
};

export const LIST_PAGE_SIZE = 20;
export const speechesQuery = (page = 1) =>
  queryOptions({
    queryKey: [...speechKeys.lists, page],
    queryFn: ({ signal }) =>
      apiGet(`${W}?page=${page}&pageSize=${LIST_PAGE_SIZE}`, speechListSchema, { signal }),
    placeholderData: keepPreviousData,
  });

export const speechQuery = (id: string) =>
  queryOptions({
    queryKey: speechKeys.one(id),
    queryFn: ({ signal }) => apiGet(`${W}/${id}`, speechViewSchema, { signal }),
    retry: (count, err) => count < 2 && !(err instanceof Error && /No speech/.test(err.message)),
  });

function useSaved() {
  const client = useQueryClient();
  return (speech?: SpeechView) => {
    if (speech) client.setQueryData(speechKeys.one(speech.id), speech);
    return Promise.all([
      client.invalidateQueries({ queryKey: speechKeys.lists }),
      client.invalidateQueries({ queryKey: ["jobs"] }),
    ]);
  };
}

export function useCreateSpeech() {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: CreateSpeechBody) => apiSend("POST", W, speechViewSchema, body),
    onSuccess: saved,
  });
}

export function useGenerateSpeech(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: GenerateSpeechBody) =>
      apiSend("POST", `${W}/${id}/generate`, speechViewSchema, body),
    onSuccess: saved,
  });
}

export function useRedoLine(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: (lineId: string) =>
      apiSend("POST", `${W}/${id}/redo`, speechViewSchema, { lineId }),
    onSuccess: saved,
  });
}

export function useCancelSpeech(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: () => apiSend("POST", `${W}/${id}/cancel`, speechViewSchema),
    onSuccess: saved,
  });
}

export function useDeleteSpeech(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend("DELETE", `${W}/${id}`, deletedSchema),
    onSuccess: () => {
      client.removeQueries({ queryKey: speechKeys.one(id) });
      return client.invalidateQueries({ queryKey: speechKeys.lists });
    },
  });
}
