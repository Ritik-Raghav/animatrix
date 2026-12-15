import { localJobProgressSchema, type JobView } from "@animatrix/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { jobQuery, keys, localJobIds, localSetupQuery, startedKey } from "./api";

function announce(job: JobView) {
  const parsed = localJobProgressSchema.safeParse(job.result);
  const progress = parsed.success ? parsed.data : null;
  const name = progress?.model ?? "Model";
  const download = job.kind === "pull_model";
  const action = download ? "download" : "check";
  if (job.state === "failed")
    toast.error(`${name} ${action} failed`, { description: job.error?.message });
  else if (job.state === "cancelled") toast(`${name} ${action} cancelled`);
  else if (progress?.checkError)
    toast.warning(`${name} downloaded but the check failed`, { description: progress.checkError });
  else if (job.state === "succeeded")
    toast.success(`${name} ${download ? "downloaded and checked" : "checked"}`);
}

/** Setup lists only active jobs. Read the final outcome once when each id disappears. */
export function useLocalSetup() {
  const setup = useQuery(localSetupQuery);
  const client = useQueryClient();
  const previous = useRef<string[]>([]);
  useEffect(() => {
    if (!setup.data || setup.isFetching || setup.isError) return;
    const active = localJobIds(setup.data);
    const started = client.getQueryData<string[]>(startedKey) ?? [];
    if (started.length) client.removeQueries({ queryKey: startedKey });
    const finished = [...new Set([...previous.current, ...started])].filter(
      (id) => !active.includes(id),
    );
    previous.current = active;
    if (!finished.length) return;
    void client.invalidateQueries({ queryKey: keys.local });
    for (const id of finished) {
      void client
        .fetchQuery(jobQuery(id))
        .then(announce)
        .catch(() => toast.error("Couldn't read the final model check or download status."));
    }
  }, [client, setup.data, setup.dataUpdatedAt, setup.isFetching, setup.isError]);
  return setup;
}
