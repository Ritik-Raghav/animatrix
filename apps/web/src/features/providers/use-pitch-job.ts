import type { SamplePitchBody } from "@animatrix/shared";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { jobQuery, startPitch } from "./api";

interface PitchRun {
  jobId: string;
  input: SamplePitchBody;
}

/** Keep each composer's latest job in memory across navigation. Only the submit action creates a job. */
export function usePitchJob(surface: "home" | "providers") {
  const client = useQueryClient();
  const key = ["ai", "pitch-run", surface] as const;
  const { data: run } = useQuery<PitchRun | null>({
    queryKey: key,
    queryFn: () => null,
    initialData: null,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const start = useMutation({
    mutationKey: key,
    mutationFn: startPitch,
    retry: false,
    onSuccess: ({ jobId }, input) => client.setQueryData<PitchRun>(key, { jobId, input }),
  });
  const job = useQuery({ ...jobQuery(run?.jobId ?? "none"), enabled: !!run });
  const submitting = useIsMutating({ mutationKey: key }) > 0;
  const running =
    submitting ||
    (!!run &&
      !job.isError &&
      (job.isPending || job.data.state === "queued" || job.data.state === "running"));
  const setupNeeded = start.error instanceof ApiError && start.error.status === 409;
  function submit(input: SamplePitchBody) {
    if (running || client.isMutating({ mutationKey: key })) return;
    start.mutate(input);
  }
  function dismiss() {
    client.setQueryData(key, null);
    start.reset();
  }
  return { submit, running, submitting, run, job, error: start.error, setupNeeded, dismiss };
}
