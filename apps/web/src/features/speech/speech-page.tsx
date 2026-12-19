import type { SpeechView } from "@animatrix/shared";
import { toast } from "sonner";
import { freedNote } from "@/lib/disk";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Download, MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { JobProgress } from "@/components/job-progress";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { usePageTitle } from "@/lib/use-page-title";
import { Notice } from "../providers/components/notice";
import {
  speechQuery,
  useCancelSpeech,
  useDeleteSpeech,
  useGenerateSpeech,
  useRedoLine,
} from "./speech-api";
import { VoicePlayer, type VoicePlayerControls } from "../projects/voice-player";
import { SpeechComposer } from "./speech-composer";
import { clock, speechStatus, TONE_CLASS } from "./speech-status";

function DownloadMenu({ audio }: { audio: NonNullable<SpeechView["audio"]> }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="primary"
          className="h-10 pointer-coarse:h-11"
          icon={<Download aria-hidden />}
        >
          Download
        </Button>
      </MenuTrigger>
      <MenuContent align="end" className="w-64">
        <MenuLabel>The mastered narration</MenuLabel>
        <MenuItem asChild className="items-start py-2">
          <a href={`${audio.wav}?download=1`} download>
            <span className="grid gap-0.5">
              <span className="font-medium">WAV</span>
              <span className="text-12 text-text-2">Lossless, for editing and the mix</span>
            </span>
          </a>
        </MenuItem>
        <MenuItem asChild className="items-start py-2">
          <a href={`${audio.mp3}?download=1`} download>
            <span className="grid gap-0.5">
              <span className="font-medium">MP3</span>
              <span className="text-12 text-text-2">Small, for sharing</span>
            </span>
          </a>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function Loaded({ speech }: { speech: SpeechView }) {
  usePageTitle(speech.title);
  const navigate = useNavigate();
  const generate = useGenerateSpeech(speech.id);
  const redo = useRedoLine(speech.id);
  const cancel = useCancelSpeech(speech.id);
  const remove = useDeleteSpeech(speech.id);
  const player = useRef<VoicePlayerControls>(null);
  const [now, setNow] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const job = speech.job;
  const working = job?.state === "queued" || job?.state === "running";
  const status = speechStatus(speech);
  const playable = speech.audio && !speech.outOfDate;
  const current = speech.lines.find(
    (l) => l.start !== null && l.duration !== null && now >= l.start && now < l.start + l.duration,
  );

  const playFrom = (seconds: number) => player.current?.playFrom(seconds);

  return (
    <>
      <Link
        to="/speech"
        className="mb-4 inline-flex items-center gap-1.5 text-13 text-text-2 hover:text-text"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Text to speech
      </Link>
      <div className="mb-6 flex items-start justify-between gap-4 border-b border-rule pb-6 sm:items-end">
        <div className="min-w-0 flex-1">
          <h1 className="type-title wrap-anywhere">{speech.title}</h1>
          <p className="mt-2 text-14 tabular-nums text-text-2">
            {speech.audio ? `${clock(speech.audio.duration)}, read by ${speech.voiceName}. ` : ""}
            <span className={TONE_CLASS[status.tone]}>{status.label}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {speech.audio && <DownloadMenu audio={speech.audio} />}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More for this speech">
                <MoreHorizontal aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem className="text-red" onSelect={() => setConfirming(true)}>
                Delete speech
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>

      <div className="grid gap-6">
        {working && job && (
          <div className="grid gap-3 border border-rule bg-panel p-4">
            <JobProgress
              label="Voice progress"
              progress={job.progress}
              phase={
                job.phase ??
                (job.state === "queued" ? "Waiting for the voice worker" : "Starting the voice")
              }
              since={job.createdAt}
              note="You can leave this page; it keeps going."
            />
            <div>
              <Button size="sm" loading={cancel.isPending} onClick={() => cancel.mutate()}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {job?.state === "failed" && job.error && (
          <Notice tone="error">
            {job.error.message}
            {job.error.hint && <span className="block text-13 text-text-2">{job.error.hint}</span>}
          </Notice>
        )}
        {speech.outOfDate && !working && (
          <Notice>
            The text changed after this was voiced. Generate again to hear the new text.
          </Notice>
        )}
        {redo.error && <Notice tone="error">{redo.error.message}</Notice>}

        {speech.audio && (
          <VoicePlayer
            key={speech.audio.wav}
            controls={player}
            label={speech.outOfDate ? "Narration (earlier text)" : "Narration"}
            src={speech.audio.mp3}
            duration={speech.audio.duration}
            peaks={speech.audio.peaks}
            words={speech.words}
            onTime={setNow}
            // The page header's rule sits just above.
            className="border-t-0 pt-0"
          />
        )}

        <section aria-labelledby="lines-heading">
          <h2 id="lines-heading" className="mb-2 type-heading">
            Lines
          </h2>
          <ol className="divide-y divide-rule border-y border-rule">
            {speech.lines.map((line) => {
              const active = current?.id === line.id;
              const redoing = working && job?.lineId === line.id;
              return (
                <li
                  key={line.id}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5 pl-1",
                    active && "bg-panel-2",
                  )}
                >
                  {playable && line.start !== null ? (
                    <button
                      type="button"
                      onClick={() => playFrom(line.start!)}
                      className="text-left text-13 tabular-nums text-blue hover:underline"
                      aria-label={`Play from ${clock(line.start)}`}
                    >
                      {clock(line.start)}
                    </button>
                  ) : (
                    <span aria-hidden className="text-13 tabular-nums text-text-2">
                      –
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-14 wrap-anywhere">{line.text}</p>
                    {line.warnings.length > 0 && (
                      <p className="mt-0.5 text-13 text-amber">
                        {line.warnings.map((w) => w.replace(/[.\s]*$/, ".")).join(" ")}
                      </p>
                    )}
                  </div>
                  {playable && (
                    <Button
                      size="sm"
                      variant={line.warnings.length ? "secondary" : "ghost"}
                      disabled={working}
                      loading={redoing || (redo.isPending && redo.variables === line.id)}
                      onClick={() => redo.mutate(line.id)}
                      aria-label={`Redo the line “${line.text.slice(0, 40)}”`}
                    >
                      Redo
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="again-heading">
          <h2 id="again-heading" className="mb-2 type-heading">
            Text
          </h2>
          <SpeechComposer
            key={speech.updatedAt}
            label="Voice again"
            initial={{ text: speech.text, pace: speech.pace, takes: speech.takes }}
            submitLabel={speech.audio ? "Generate again" : "Generate"}
            busy={generate.isPending}
            disabled={working}
            error={generate.error?.message ?? null}
            onSubmit={(draft) => generate.mutate(draft)}
          />
        </section>
      </div>

      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent className="top-1/2 -translate-y-1/2 p-5 sm:p-6">
            <DialogTitle className="type-heading">Delete {speech.title}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              This can’t be undone. Its audio and takes are removed from this computer. A job still
              running stops.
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
                    onSuccess: ({ freedBytes }) => {
                      toast(`${speech.title} deleted`, { description: freedNote(freedBytes) });
                      void navigate({ to: "/speech" });
                    },
                    onError: (err) =>
                      toast.error("It wasn’t deleted", { description: err.message }),
                  })
                }
              >
                Delete permanently
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function SpeechPage({ speechId }: { speechId: string }) {
  const speech = useQuery(speechQuery(speechId));
  return (
    <Page className="max-w-[1024px]">
      {speech.data ? (
        <Loaded speech={speech.data} />
      ) : speech.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 py-2">
          <h1 className="type-title">This speech didn’t load</h1>
          <p className="text-14 text-text-2">{speech.error.message}</p>
          <div className="flex gap-2">
            <Button onClick={() => void speech.refetch()}>Try again</Button>
            <Button asChild variant="ghost">
              <Link to="/speech">All speeches</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4" aria-busy="true" aria-label="Loading the speech">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-12" />
          <Skeleton className="h-40" />
        </div>
      )}
    </Page>
  );
}
