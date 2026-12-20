import {
  deletedLocalModelSchema,
  cliStatusSchema,
  connectionResultSchema,
  hardwareViewSchema,
  jobViewSchema,
  localRuntimesSchema,
  localSetupSchema,
  type LocalSetup,
  providerViewSchema,
  registrySchema,
  stageModelsSchema,
  type CreateProviderBody,
  type PutHardwareBody,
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

export const cliQuery = queryOptions({
  queryKey: ["ai", "cli"],
  queryFn: ({ signal }) => apiGet(`${W}/cli`, cliStatusSchema, { signal }),
  retry: false,
  staleTime: 30000,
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

export function startPitch(body: SamplePitchBody) {
  return apiSend("POST", `${W}/sample-pitch`, z.object({ jobId: z.uuid() }), body);
}

export function useUpdateProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; label?: string; apiKey?: string }) =>
      apiSend("PATCH", `/api/v1/providers/${id}`, providerViewSchema, body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.providers }),
  });
}

// ─── Local model setup (M2b) ────────────────────────────────────────────────

export const setupKey = ["ai", "local-setup"] as const;

/** Polls once a second while a download or check runs, otherwise stays put. */
export const localSetupQuery = queryOptions({
  queryKey: setupKey,
  queryFn: ({ signal }) => apiGet(`${W}/local/setup`, localSetupSchema, { signal }),
  retry: false,
  refetchInterval: (query) => {
    const data = query.state.data;
    const busy = data && (data.models.some((m) => m.job) || data.checks.length > 0);
    return busy ? 1_000 : false;
  },
});

export function useSaveHardware() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PutHardwareBody) =>
      apiSend("PUT", `${W}/hardware`, hardwareViewSchema, body),
    onSuccess: () => client.invalidateQueries({ queryKey: setupKey }),
  });
}

// Track the returned id even when a job finishes before the first setup poll.
export const startedKey = ["ai", "local-started"] as const;
export function localJobIds(setup: LocalSetup) {
  return [
    ...setup.checks.map((j) => j.id),
    ...setup.models.flatMap((m) => (m.job ? [m.job.id] : [])),
  ];
}
function useLocalJobStarted() {
  const client = useQueryClient();
  return ({ jobId }: { jobId: string }) => {
    client.setQueryData<string[]>(startedKey, (ids) => [...(ids ?? []), jobId]);
    return client.invalidateQueries({ queryKey: setupKey });
  };
}

export function useStartDownload() {
  const onSuccess = useLocalJobStarted();
  return useMutation({
    mutationFn: (model: string) =>
      apiSend("POST", `${W}/local/downloads`, z.object({ jobId: z.uuid() }), { model }),
    onSuccess,
  });
}

export function useStartCheck() {
  const onSuccess = useLocalJobStarted();
  return useMutation({
    mutationFn: (body: { provider: "ollama" | "lmstudio"; model: string }) =>
      apiSend("POST", `${W}/local/checks`, z.object({ jobId: z.uuid() }), body),
    onSuccess,
  });
}

export function useCancelJob() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiSend("POST", `/api/v1/jobs/${id}/cancel`, jobViewSchema),
    onSuccess: () => client.invalidateQueries({ queryKey: setupKey }),
  });
}

/** Deletes a downloaded Ollama model; `release` also removes it from the steps that use it. */
export function useDeleteLocalModel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ model, release }: { model: string; release: boolean }) =>
      apiSend(
        "DELETE",
        `${W}/local/models?${new URLSearchParams({ model, ...(release ? { release: "1" } : {}) }).toString()}`,
        deletedLocalModelSchema,
      ),
    onSuccess: () =>
      Promise.all(
        [keys.local, setupKey, keys.stages].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
