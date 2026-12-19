import type { LocalVoiceView } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Download, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { JobProgress } from "@/components/job-progress";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatGb, formatMb } from "../format";
import {
  localVoiceQuery,
  useAddTtsProvider,
  useCancelLocalVoice,
  useInstallLocalVoice,
  useRemoveLocalVoice,
  useTestTtsProvider,
} from "../voice-api";
import { Notice } from "./notice";
import { SectionHeading } from "./section-heading";

/** One part of the local voice: what it is, its size and licence, and whether it's here. */
function Part({
  name,
  detail,
  size,
  installed,
  note,
}: {
  name: string;
  detail: string;
  size: number;
  installed: boolean;
  note?: string | undefined;
}) {
  return (
    <tr className="border-t border-rule first:border-t-0">
      <th scope="row" className="py-3 pl-2 pr-3 text-left align-top font-normal sm:pl-3">
        <span className="block text-14 font-medium text-text">{name}</span>
        <span className="mt-0.5 block text-text-2">{detail}</span>
      </th>
      <td className="whitespace-nowrap py-3 pr-3 text-right align-top tabular-nums text-text-2">
        {formatGb(size)}
      </td>
      <td className="w-24 py-3 pr-2 text-right align-top sm:w-36 sm:pr-3">
        {installed ? (
          <span className="inline-flex items-center gap-1.5 text-text-2">
            <Check aria-hidden className="size-4 text-green" />
            {note ?? "Installed"}
          </span>
        ) : (
          <span className="text-text-2">To download</span>
        )}
      </td>
    </tr>
  );
}

function Loaded({ local }: { local: LocalVoiceView }) {
  const install = useInstallLocalVoice();
  const cancel = useCancelLocalVoice();
  const remove = useRemoveLocalVoice();
  const add = useAddTtsProvider();
  const test = useTestTtsProvider();
  const [confirming, setConfirming] = useState(false);
  const job = local.job;
  const working = job?.state === "queued" || job?.state === "running";
  const failed = job?.state === "failed" && local.verdict !== "ready";
  const managedSize =
    local.environment.sizeGb +
    local.models.filter((m) => m.installed).reduce((n, m) => n + m.downloadGb, 0);

  // When an install finishes, say so once.
  const was = useRef(working);
  useEffect(() => {
    if (was.current && !working && job?.state === "succeeded")
      toast.success("The local voice is installed", {
        description: local.connected ? "It starts by itself when a voice is needed." : "Connect it to choose a voice.", // prettier-ignore
      });
    was.current = working;
  }, [working, job?.state, local.connected]);

  const connect = async () => {
    try {
      const row = await add.mutateAsync({ provider: "qwenLocal" });
      const result = await test.mutateAsync(row.id);
      if (result.status === "connected")
        toast.success("Qwen3-TTS connected", { description: `${result.voices} voices available.` }); // prettier-ignore
      else
        toast.warning("Qwen3-TTS was added but isn't answering", {
          description: [result.error, result.hint].filter(Boolean).join(" "),
        });
    } catch (err) {
      toast.error("Qwen3-TTS couldn't be added", { description: (err as Error).message });
    }
  };

  const gpu = local.gpu
    ? `${local.gpu.name.replace(/^NVIDIA /, "")}, ${formatMb(local.gpu.vramMb)} of graphics memory.`
    : "No graphics card detected.";
  const disk = local.freeDiskMb !== null ? ` ${formatMb(local.freeDiskMb)} free on the disk.` : "";

  return (
    <div className="grid gap-4">
      <p className="text-13 tabular-nums text-text-2">
        {gpu}
        {disk}
      </p>

      <table
        aria-label="Local voice parts"
        className="w-full border-y border-rule text-left text-13"
      >
        <tbody>
          <Part
            name="Python environment"
            detail="PyTorch with CUDA, the Qwen voice packages and the audio tools"
            size={local.environment.sizeGb}
            installed={local.environment.installed}
            note={local.environment.source === "own" ? "Your own setup" : undefined}
          />
          {local.models.map((m) => (
            <Part
              key={m.id}
              name={m.label}
              detail={`${m.role === "voice" ? "The voice" : "Checks each take against the script"}. ${m.licence} licence.`}
              size={m.downloadGb}
              installed={m.installed}
            />
          ))}
        </tbody>
      </table>

      {working && job ? (
        <div className="grid gap-3 border border-rule bg-panel p-4">
          <JobProgress
            label="Local voice install progress"
            progress={job.progress}
            phase={
              job.phase ?? (job.state === "queued" ? "Waiting for the voice worker" : "Starting")
            }
            since={job.createdAt}
            note="You can leave this page; finished parts are kept if it stops."
          />
          <div>
            <Button size="sm" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              Cancel
            </Button>
          </div>
        </div>
      ) : local.verdict === "ready" ? (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="inline-flex items-start gap-1.5 text-14">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-green" />
            {local.connected
              ? "Ready. The voice server starts by itself when a voice is needed and stops when idle."
              : "Installed. Connect it, then choose it as the default voice below."}
          </p>
          {!local.connected && (
            <Button
              size="sm"
              variant="primary"
              loading={add.isPending || test.isPending}
              onClick={() => void connect()}
            >
              Connect Qwen3-TTS
            </Button>
          )}
        </div>
      ) : local.verdict === "install" ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="primary"
            icon={<Download aria-hidden />}
            loading={install.isPending}
            onClick={() =>
              install.mutate(undefined, {
                onError: (err) => toast.error("The install didn't start", { description: err.message }), // prettier-ignore
              })
            }
          >
            {failed ? "Install again" : `Install, about ${formatGb(local.needGb)}`}
          </Button>
          <p className="text-13 text-text-2">
            {local.reason} Nothing downloads until you press Install.
          </p>
        </div>
      ) : (
        <Notice>{local.reason}</Notice>
      )}

      {failed && job.error && (
        <Notice tone="error">
          {job.error.message}
          {job.error.hint && <span className="block text-13 text-text-2">{job.error.hint}</span>}
        </Notice>
      )}

      {local.canUninstall && !working && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
            Remove the local voice
          </Button>
        </div>
      )}

      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Remove the local voice?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              This deletes the environment and the models Animatrix downloaded, about{" "}
              {formatGb(managedSize)}. Installing again downloads them again.
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost" className="h-11 px-3">
                  Keep it
                </Button>
              </DialogClose>
              <Button
                variant="danger"
                className="h-11 px-4"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(undefined, {
                    onSuccess: () => setConfirming(false),
                    onError: (err) => toast.error(err.message),
                  })
                }
              >
                Remove
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/**
 * The local voice (AI providers → Voice): what this computer has, whether it should run the
 * voice itself, and an install that builds the environment and downloads the models.
 */
export function LocalVoice() {
  const local = useQuery(localVoiceQuery);
  return (
    <section aria-labelledby="local-voice-h">
      <SectionHeading
        id="local-voice-h"
        description="Qwen3-TTS on this computer's graphics card: free, private, and voiced through the full take checks."
        aside={
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw aria-hidden />}
            loading={local.isFetching}
            onClick={() => void local.refetch()}
          >
            Check again
          </Button>
        }
      >
        Local voice
      </SectionHeading>
      {local.data ? (
        <Loaded local={local.data} />
      ) : local.isError ? (
        <Notice
          tone="error"
          action={
            <Button size="sm" onClick={() => void local.refetch()}>
              Try again
            </Button>
          }
        >
          This computer couldn't be checked. {local.error.message}
        </Notice>
      ) : (
        <div className="grid gap-3" aria-busy="true" aria-label="Checking this computer">
          <Skeleton className="h-4 w-72" />
          <Skeleton className="h-32" />
        </div>
      )}
    </section>
  );
}
