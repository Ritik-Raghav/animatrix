import {
  connectionResultSchema,
  jobViewSchema,
  localRuntimesSchema,
  providerViewSchema,
  registrySchema,
  stageModelsSchema,
  type CreateProviderBody,
  type PutStageModelsBody,
  type SamplePitchBody,
  type StageModels,
} from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiGet, apiSend } from "@/lib/api";

/** The built-in workspace until accounts arrive (M1). */
const W = "/api/v1/workspaces/current";

export const keys = {
  registry: ["ai", "registry"] as const,
  providers: ["ai", "providers"] as const,
  local: ["ai", "local"] as const,
  stages: ["ai", "stage-models"] as const,
  test: (id: string) => ["ai", "test", id] as const,
  job: (id: string) => ["ai", "job", id] as const,
};

export const registryQuery = queryOptions({
  queryKey: keys.registry,
  queryFn: ({ signal }) => apiGet("/api/v1/registry", registrySchema, { signal }),
  staleTime: Infinity,
});

export const providersQuery = queryOptions({
  queryKey: keys.providers,
  queryFn: ({ signal }) =>
    apiGet(`${W}/providers`, z.object({ providers: z.array(providerViewSchema) }), { signal }),
});

export const localQuery = queryOptions({
  queryKey: keys.local,
  queryFn: ({ signal }) => apiGet(`${W}/local`, localRuntimesSchema, { signal }),
  retry: false,
});

export const stageModelsQuery = queryOptions({
  queryKey: keys.stages,
  queryFn: ({ signal }) => apiGet(`${W}/stage-models`, stageModelsSchema, { signal }),
});

/**
 * A job's state. M2a polls once a second while it runs; the SSE stream (F23) replaces this.
 */
export const jobQuery = (id: string) =>
  queryOptions({
    queryKey: keys.job(id),
    queryFn: ({ signal }) => apiGet(`/api/v1/jobs/${id}`, jobViewSchema, { signal }),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "queued" || state === "running" ? 1_000 : false;
    },
  });

export function useAddProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProviderBody) =>
      apiSend("POST", `${W}/providers`, providerViewSchema, body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.providers }),
  });
}

export function useTestProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiSend("POST", `/api/v1/providers/${id}/test`, connectionResultSchema),
    onSuccess: (result, id) => {
      client.setQueryData(keys.test(id), result);
      return client.invalidateQueries({ queryKey: keys.providers });
    },
  });
}

export function useRemoveProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiSend("DELETE", `/api/v1/providers/${id}`, null),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.providers }),
        client.invalidateQueries({ queryKey: keys.stages }),
      ]),
  });
}

export function useSaveStages() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PutStageModelsBody) =>
      apiSend("PUT", `${W}/stage-models`, stageModelsSchema, body),
    onSuccess: (data: StageModels) => client.setQueryData(keys.stages, data),
  });
}

export function useSamplePitch() {
  return useMutation({
    mutationFn: (body: SamplePitchBody) =>
      apiSend("POST", `${W}/sample-pitch`, z.object({ jobId: z.uuid() }), body),
  });
}

export function useUpdateProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; label?: string; apiKey?: string }) =>
      apiSend("PATCH", `/api/v1/providers/${id}`, providerViewSchema, body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.providers }),
  });
}
