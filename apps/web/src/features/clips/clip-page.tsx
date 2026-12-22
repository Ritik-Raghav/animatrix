import { TONES, type ClipQuality, type ClipView } from "@animatrix/shared";
import { toast } from "sonner";
import { freedNote } from "@/lib/disk";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ChevronDown, Download, MoreHorizontal } from "lucide-react";
import { useState } from "react";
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
  clipQuery,
  useCancelClip,
  useDeleteClip,
  useGenerateClip,
  useRenderClip,
} from "./clip-api";
import { ClipComposer } from "./clip-composer";
import { clipStatus, lengthLabel, shapeLabel, TONE_CLASS } from "./clip-status";

const QUALITY = {
  "1080p": { label: "1080p", detail: "Full HD, quicker" },
  "4k": { label: "4K", detail: "3840 wide, the studio's master size" },
} as const;
const megabytes = (b: number) =>
  b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} kB` : `${(b / 1e6).toFixed(b < 1e8 ? 1 : 0)} MB`;
const TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function RenderMenu({ clip, disabled }: { clip: ClipView; disabled: boolean }) {
  const render = useRenderClip(clip.id);
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled || render.isPending}>
        <Button variant="primary" loading={render.isPending} className="h-10 pointer-coarse:h-11">
          Render
          <ChevronDown aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end" className="w-64">
        <MenuLabel>Render the whole animation</MenuLabel>
        {(Object.keys(QUALITY) as ClipQuality[]).map((q) => (
          <MenuItem key={q} onSelect={() => render.mutate(q)} className="items-start py-2">
            <span className="grid gap-0.5">
              <span className="font-medium">{QUALITY[q].label}</span>
              <span className="text-12 text-text-2">{QUALITY[q].detail}</span>
            </span>
          </MenuItem>
        ))}
      </MenuContent>
      {render.error && (
        <p role="alert" className="text-13 text-red">
          {render.error.message}
        </p>
      )}
    </Menu>
  );
}

function Loaded({ clip }: { clip: ClipView }) {
  usePageTitle(clip.title);
  const navigate = useNavigate();
  const generate = useGenerateClip(clip.id);
  const cancel = useCancelClip(clip.id);
  const remove = useDeleteClip(clip.id);
  const [confirming, setConfirming] = useState(false);
  const job = clip.job;
  const working = job?.state === "queued" || job?.state === "running";
  const status = clipStatus(clip);
  const portrait = clip.format === "short";

  return (
    <>
      <Link
        to="/animation"
        className="mb-4 inline-flex items-center gap-1.5 text-13 text-text-2 hover:text-text"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Animation
      </Link>
      <div className="mb-6 flex items-start justify-between gap-4 border-b border-rule pb-6 sm:items-end">
        <div className="min-w-0 flex-1">
          <h1 className="type-title wrap-anywhere">{clip.title}</h1>
          <p className="mt-2 text-14 tabular-nums text-text-2">
            {lengthLabel(clip.seconds)}, {shapeLabel(clip.format).toLowerCase()},{" "}
            {TONES[clip.tone].label.toLowerCase()}.{" "}
            <span className={TONE_CLASS[status.tone]}>{status.label}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {clip.preview && <RenderMenu clip={clip} disabled={working} />}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More for this animation">
                <MoreHorizontal aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem className="text-red" onSelect={() => setConfirming(true)}>
                Delete animation
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>

      <div className="grid gap-6">
        {working && job && (
          <div className="grid gap-3 border border-rule bg-panel p-4">
            <JobProgress
              label={job.kind === "clip_render" ? "Render progress" : "Animation progress"}
              progress={job.progress}
              phase={
                job.phase ??
                (job.state === "queued"
                  ? "Waiting for the worker"
                  : job.kind === "clip_render"
                    ? "Starting the render"
                    : "Starting the animator")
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
        {clip.outOfDate && !working && (
          <Notice>
            The preview is from an earlier script, length, shape or tone. Generate again.
          </Notice>
        )}
        {clip.warnings.map((w) => (
          <Notice key={w}>{w}</Notice>
        ))}

        {clip.preview ? (
          <figure className="grid gap-2">
            <video
              key={clip.preview}
              src={clip.preview}
              controls
              preload="metadata"
              playsInline
              aria-label="Animation preview"
              className={cn(
                "w-full bg-stage",
                portrait ? "mx-auto aspect-[9/16] max-h-[70dvh] w-auto" : "aspect-video",
              )}
            />
            <figcaption className="text-13 text-text-2">
              Quarter-size preview. There’s no voice yet, so the timing follows an even reading of
              the script.
            </figcaption>
          </figure>
        ) : (
          !working && (
            <p className="border-y border-rule py-4 text-14 text-text-2">
              No preview yet. Generate the animation to see it here.
            </p>
          )
        )}

        {clip.renders.length > 0 && (
          <section aria-labelledby="renders-heading">
            <h2 id="renders-heading" className="mb-2 type-heading">
              Renders
            </h2>
            <ul className="divide-y divide-rule border-y border-rule">
              {clip.renders.map((r) => (
                <li key={r.url} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-2.5">
                  <span className="w-14 text-14 font-medium">{QUALITY[r.quality].label}</span>
                  <span className="text-13 tabular-nums text-text-2">{megabytes(r.bytes)}</span>
                  <span className="text-13 tabular-nums text-text-2">
                    {TIME.format(new Date(r.at))}
                    {!r.current && ", before the latest generation"}
                  </span>
                  <Button asChild size="sm" variant="ghost" className="ml-auto">
                    <a href={`${r.url}?download=1`} download>
                      <Download aria-hidden />
                      Download
                    </a>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {clip.summary && (
          <details className="text-14">
            <summary className="cursor-pointer text-text-2">What the animator did</summary>
            <p className="mt-2 whitespace-pre-line text-text-2">{clip.summary}</p>
          </details>
        )}

        <section aria-labelledby="again-heading">
          <h2 id="again-heading" className="mb-2 type-heading">
            Script
          </h2>
          <ClipComposer
            key={clip.revision + clip.updatedAt}
            initial={{
              script: clip.script,
              seconds: clip.seconds,
              format: clip.format,
              tone: clip.tone,
            }}
            submitLabel={clip.preview ? "Generate again" : "Generate"}
            note={Boolean(clip.preview)}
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
            <DialogTitle className="type-heading">Delete {clip.title}?</DialogTitle>
            <DialogDescription className="mt-2 text-14 text-text-2">
              This can’t be undone. Its preview and renders are removed from this computer. A job
              still running stops.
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
                      toast(`${clip.title} deleted`, { description: freedNote(freedBytes) });
                      void navigate({ to: "/animation" });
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

export function ClipPage({ clipId }: { clipId: string }) {
  const clip = useQuery(clipQuery(clipId));
  return (
    <Page className="max-w-[1024px]">
      {clip.data ? (
        <Loaded clip={clip.data} />
      ) : clip.isError ? (
        <div role="alert" className="grid justify-items-start gap-3 py-2">
          <h1 className="type-title">This animation didn’t load</h1>
          <p className="text-14 text-text-2">{clip.error.message}</p>
          <div className="flex gap-2">
            <Button onClick={() => void clip.refetch()}>Try again</Button>
            <Button asChild variant="ghost">
              <Link to="/animation">All animations</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4" aria-busy="true" aria-label="Loading the animation">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="aspect-video" />
        </div>
      )}
    </Page>
  );
}
