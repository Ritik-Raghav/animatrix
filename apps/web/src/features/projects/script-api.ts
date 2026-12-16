import {
  jobViewSchema,
  rewriteOutputSchema,
  scriptSettingsSchema,
  spellResultSchema,
  type RewriteInput,
  type ScriptSettings,
} from "@animatrix/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { z } from "zod";
import { apiGet, apiSend } from "@/lib/api";
const root = "/api/v1/workspaces/current";
const settingsPath = root + "/script/settings";
const key = ["script", "settings"];
export function useScriptSettings() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiGet(settingsPath, scriptSettingsSchema, { signal }),
  });
  const save = useMutation({
    mutationFn: (settings: ScriptSettings) =>
      apiSend("PUT", settingsPath, scriptSettingsSchema, settings),
    onSuccess: (settings) => client.setQueryData(key, settings),
  });
  return { query, save };
}
export function useSpelling(texts: string[], settings: ScriptSettings) {
  const fingerprint = JSON.stringify({ texts, settings });
  const [stable, setStable] = useState(fingerprint);
  useEffect(() => {
    const timeout = setTimeout(() => setStable(fingerprint), 300);
    return () => clearTimeout(timeout);
  }, [fingerprint]);
  const query = useQuery({
    queryKey: ["script", "spell", stable],
    enabled: fingerprint === stable,
    gcTime: 0,
    retry: 1,
    queryFn: () => apiSend("POST", root + "/script/spelling", spellResultSchema, { texts }),
  });
  return { query, waiting: fingerprint !== stable || query.isFetching };
}
export function useRewrite(projectId: string) {
  return useMutation({
    mutationFn: async (input: RewriteInput) => {
      const job = await apiSend(
        "POST",
        root + "/projects/" + projectId + "/script/rewrite",
        z.object({ jobId: z.uuid() }),
        input,
      );
      for (let i = 0; i < 600; i++) {
        const status = await apiGet("/api/v1/jobs/" + job.jobId, jobViewSchema);
        if (status.state === "succeeded") return rewriteOutputSchema.parse(status.result).text;
        if (status.state === "failed" || status.state === "cancelled")
          throw Error(status.error?.message ?? "The rewrite stopped.");
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw Error("The rewrite timed out. Check Jobs.");
    },
  });
}
