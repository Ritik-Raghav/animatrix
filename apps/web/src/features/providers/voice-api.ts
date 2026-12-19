import {
  jobViewSchema,
  localVoiceViewSchema,
  ttsProviderViewSchema,
  ttsRegistrySchema,
  ttsTestResultSchema,
  voiceInfoSchema,
  voicePreviewResultSchema,
  voiceSetupSchema,
  type Pronunciation,
  type TtsProviderId,
  type VoicePreviewBody,
  type VoiceSetup,
} from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiGet, apiSend, apiUpload } from "@/lib/api";

/** The built-in workspace until accounts arrive (M1). */
const W = "/api/v1/workspaces/current";

export const voiceKeys = {
  registry: ["voice", "registry"] as const,
  providers: ["voice", "providers"] as const,
  setup: ["voice", "setup"] as const,
  voices: (providerId: string) => ["voice", "voices", providerId] as const,
  local: ["voice", "local"] as const,
};

/** The local voice on this computer; polled while it installs. */
export const localVoiceQuery = queryOptions({
  queryKey: voiceKeys.local,
  queryFn: ({ signal }) => apiGet(`${W}/voice/local`, localVoiceViewSchema, { signal }),
  refetchInterval: (query) => {
    const state = query.state.data?.job?.state;
    return state === "queued" || state === "running" ? 2_000 : false;
  },
});

function useLocalVoiceAction(method: "POST" | "DELETE", path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiSend(method, `${W}/voice/local${path}`, localVoiceViewSchema),
    onSuccess: (view) => {
      client.setQueryData(voiceKeys.local, view);
      return Promise.all([
        client.invalidateQueries({ queryKey: voiceKeys.providers }),
        client.invalidateQueries({ queryKey: ["jobs"] }),
      ]);
    },
  });
}
export const useInstallLocalVoice = () => useLocalVoiceAction("POST", "/install");
export const useCancelLocalVoice = () => useLocalVoiceAction("POST", "/cancel");
export const useRemoveLocalVoice = () => useLocalVoiceAction("DELETE", "");

export const ttsRegistryQuery = queryOptions({
  queryKey: voiceKeys.registry,
  queryFn: ({ signal }) => apiGet("/api/v1/voice/registry", ttsRegistrySchema, { signal }),
  staleTime: Infinity,
});

export const ttsProvidersQuery = queryOptions({
  queryKey: voiceKeys.providers,
  queryFn: ({ signal }) =>
    apiGet(`${W}/voice/providers`, z.object({ providers: z.array(ttsProviderViewSchema) }), {
      signal,
    }),
});

export const voiceSetupQuery = queryOptions({
  queryKey: voiceKeys.setup,
  queryFn: ({ signal }) => apiGet(`${W}/voice`, voiceSetupSchema, { signal }),
});

export const voicesQuery = (providerId: string) =>
  queryOptions({
    queryKey: voiceKeys.voices(providerId),
    queryFn: ({ signal }) =>
      apiGet(
        `${W}/voice/providers/${providerId}/voices`,
        z.object({ voices: z.array(voiceInfoSchema) }),
        { signal },
      ),
    retry: false,
    staleTime: 5 * 60_000,
  });

export function useAddTtsProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { provider: TtsProviderId; apiKey?: string }) =>
      apiSend("POST", `${W}/voice/providers`, ttsProviderViewSchema, body),
    onSuccess: () => client.invalidateQueries({ queryKey: voiceKeys.providers }),
  });
}

export function useTestTtsProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiSend("POST", `${W}/voice/providers/${id}/test`, ttsTestResultSchema),
    onSuccess: (_result, id) =>
      Promise.all([
        client.invalidateQueries({ queryKey: voiceKeys.providers }),
        client.invalidateQueries({ queryKey: voiceKeys.voices(id) }),
      ]),
  });
}

export function useRemoveTtsProvider() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiSend("DELETE", `${W}/voice/providers/${id}`, null),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: voiceKeys.providers }),
        client.invalidateQueries({ queryKey: voiceKeys.setup }),
      ]),
  });
}

function useSetupMutation<T>(send: (body: T) => Promise<VoiceSetup>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (setup) => client.setQueryData(voiceKeys.setup, setup),
  });
}

export const useSaveDefaultVoice = () =>
  useSetupMutation((body: Omit<NonNullable<VoiceSetup["voice"]>, "provider">) =>
    apiSend("PUT", `${W}/voice/default`, voiceSetupSchema, body),
  );

export const useSavePronunciations = () =>
  useSetupMutation((entries: Pronunciation[]) =>
    apiSend("PUT", `${W}/voice/pronunciations`, voiceSetupSchema, { entries }),
  );

export const useMeasureProfile = () =>
  useSetupMutation((file: File) =>
    apiUpload(`${W}/voice/profile?name=${encodeURIComponent(file.name)}`, file, voiceSetupSchema),
  );

export const useRemoveProfile = () =>
  useSetupMutation(() => apiSend("DELETE", `${W}/voice/profile`, voiceSetupSchema));

const previewStart = z.union([voicePreviewResultSchema, z.object({ jobId: z.uuid() })]);

export const previewUrl = (previewId: string) => `/api/v1/voice/previews/${previewId}`;

/**
 * Asks for a preview and waits for it: cached previews come back at once, new ones run as a
 * job on the `tts` queue, polled once a second (SSE replaces this in F23).
 */
export async function requestPreview(body: VoicePreviewBody, signal: AbortSignal) {
  const started = await apiSend("POST", `${W}/voice/previews`, previewStart, body);
  if ("previewId" in started) return started;
  for (;;) {
    await new Promise((r) => setTimeout(r, 1_000));
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const job = await apiGet(`/api/v1/jobs/${started.jobId}`, jobViewSchema, { signal });
    if (job.state === "succeeded") return voicePreviewResultSchema.parse(job.result);
    if (job.state === "failed" || job.state === "cancelled")
      throw new Error(
        [job.error?.message ?? "The preview didn't finish.", job.error?.hint]
          .filter(Boolean)
          .join(" "),
      );
  }
}
