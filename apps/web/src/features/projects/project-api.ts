import {
  pdfPagesSchema,
  type StyleFrames,
  type Animation,
  type Sound,
  type PublishingKit,
  type RenderPreset,
  type TimingEdits,
  type NarrationRequest,
  type ResearchInput,
  type ResearchContent,
  type BeatsContent,
  type ScriptContent,
  projectViewSchema,
  runStepResultSchema,
  versionViewSchema,
  type CreateProjectBody,
  type Direction,
  type StepKind,
  deletedSchema,
} from "@animatrix/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiUpload, apiGet, apiSend } from "@/lib/api";

const W = "/api/v1/workspaces/current";

export const projectKeys = {
  all: ["projects"] as const,
  one: (id: string) => ["projects", id] as const,
  versions: (id: string, kind: StepKind) => ["projects", id, "versions", kind] as const,
};

export const projectQuery = (id: string) =>
  queryOptions({
    queryKey: projectKeys.one(id),
    queryFn: ({ signal }) => apiGet(`${W}/projects/${id}`, projectViewSchema, { signal }),
    retry: (count, err) => count < 2 && !(err instanceof Error && /No project/.test(err.message)),
  });

export const versionsQuery = (id: string, kind: StepKind) =>
  queryOptions({
    queryKey: projectKeys.versions(id, kind),
    queryFn: ({ signal }) =>
      apiGet(
        `${W}/projects/${id}/steps/${kind}/versions`,
        z.object({ versions: z.array(versionViewSchema) }),
        { signal },
      ),
  });

/** Every write refreshes the project, Home and the jobs list. */
function useRefresh() {
  const client = useQueryClient();
  return (projectId?: string) =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["studio"] }),
      client.invalidateQueries({ queryKey: ["jobs"] }),
      client.invalidateQueries({
        queryKey: projectId ? projectKeys.one(projectId) : projectKeys.all,
      }),
    ]);
}

export function useCreateProject() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreateProjectBody) =>
      apiSend("POST", `${W}/projects`, projectViewSchema, body),
    onSuccess: () => refresh(),
  });
}

/** Add a new sound the creator downloaded from its page, after checking it (F17). */
export function useAddSound(projectId: string) {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ pickId, file }: { pickId: string; file: File }) => {
      if (file.size > 200_000_000) throw Error("Choose a sound up to 200 MB.");
      return apiUpload(
        `${W}/projects/${projectId}/sound/picks/${pickId}/file?checked=1`,
        file,
        projectViewSchema,
      );
    },
    onSuccess: (project) => {
      client.setQueryData(projectKeys.one(projectId), project);
      return refresh(projectId);
    },
  });
}

export type StepActionName =
  "unlock" | "versions" | "run" | "approve" | "request-changes" | "cancel" | "reopen";

export function usePdf(projectId: string) {
  return useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 2097152) throw Error("Choose a PDF up to 2 MB.");
      return {
        name: file.name,
        pages: await apiUpload(`${W}/projects/${projectId}/research/pdf`, file, pdfPagesSchema),
      };
    },
  });
}
export function useStepAction(projectId: string) {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({
      kind,
      action,
      body,
    }: {
      kind: StepKind;
      action: StepActionName;
      body: {
        version: number;
        choice?: number;
        preset?: RenderPreset;
        note?: string;
        count?: number;
        research?: ResearchInput;
        narration?: NarrationRequest;
        content?:
          | ResearchContent
          | BeatsContent
          | ScriptContent
          | TimingEdits
          | StyleFrames
          | Animation
          | Sound
          | PublishingKit;
        reasons?: Record<string, string>;
      };
    }) => {
      const path = `${W}/projects/${projectId}/steps/${kind}/${action}`;
      if (action === "run" || action === "request-changes") {
        // One key per click, so a double submit can't start two jobs (F23-T05).
        const res = await apiSend("POST", path, runStepResultSchema, body, {
          "Idempotency-Key": crypto.randomUUID(),
        });
        return res.project;
      }
      return apiSend("POST", path, projectViewSchema, body);
    },
    onSuccess: (project, { kind }) => {
      void client.invalidateQueries({ queryKey: projectKeys.versions(projectId, kind) });
      client.setQueryData(projectKeys.one(projectId), project);
      return refresh(projectId);
    },
  });
}

export function useRestoreVersion(projectId: string) {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ kind, n, version }: { kind: StepKind; n: number; version: number }) =>
      apiSend(
        "POST",
        `${W}/projects/${projectId}/steps/${kind}/versions/${n}/restore`,
        projectViewSchema,
        {
          version,
        },
      ),
    onSuccess: (project, { kind }) => {
      client.setQueryData(projectKeys.one(projectId), project);
      void client.invalidateQueries({ queryKey: projectKeys.versions(projectId, kind) });
      return refresh(projectId);
    },
  });
}

export function useUpdateProject(projectId: string) {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: {
      title?: string;
      status?: "active" | "archived";
      direction?: Partial<Pick<Direction, "genre" | "tone">>;
    }) => apiSend("PATCH", `${W}/projects/${projectId}`, projectViewSchema, body),
    onSuccess: (project) => {
      client.setQueryData(projectKeys.one(projectId), project);
      return refresh(projectId);
    },
  });
}

export function useDeleteProject() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (projectId: string) =>
      apiSend("DELETE", `${W}/projects/${projectId}`, deletedSchema),
    onSuccess: () => refresh(),
  });
}
