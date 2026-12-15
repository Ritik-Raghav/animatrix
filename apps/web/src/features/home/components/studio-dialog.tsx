import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/cn";
import { useState, useRef, useLayoutEffect } from "react";
import { formatDay, scriptEstimate, SAMPLE_WORDS_PER_MINUTE } from "../format";
import { Frame } from "@/components/frame";
import { ProjectPreview } from "./project-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArtworkSvg } from "../artwork/artwork";
import { useStudioChange } from "../use-studio";
import type { Checkpoint, StudioOverview } from "../types";

export type Detail =
  { kind: "checkpoint"; item: Checkpoint; fromPreview?: boolean } | { kind: "project"; id: string };

export function StudioDialog({
  detail,
  data,
  open,
  restore,
}: {
  detail: Detail;
  data: StudioOverview;
  open: (detail: Detail) => void;
  restore: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const previousKind = useRef(detail.kind);
  useLayoutEffect(() => {
    if (previousKind.current !== detail.kind && panel.current) {
      panel.current.scrollTop = 0;
      panel.current.focus({ preventScroll: true });
    }
    previousKind.current = detail.kind;
  }, [detail.kind]);
  const [visible, setVisible] = useState(true);
  const change = useStudioChange();
  const [choice, setChoice] = useState<number>();
  const project =
    detail.kind === "project" ? data.projects.find((p) => p.id === detail.id) : undefined;
  const checkpoint = detail.kind === "checkpoint" ? detail.item : undefined;
  const title = checkpoint?.action;
  const description = checkpoint?.projectTitle;
  const review = checkpoint?.review;
  const approval =
    review?.kind === "choices"
      ? "Use selection"
      : review?.kind === "scripts"
        ? "Approve all three"
        : "Approve cues";
  return (
    <Dialog open={visible} onOpenChange={setVisible}>
      <DialogContent
        ref={panel}
        onOpenAutoFocus={(event) => {
          if (!project) return;
          event.preventDefault();
          panel.current?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (!project || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!direction) return;
          event.preventDefault();
          const target = data.projects[data.projects.indexOf(project) + direction];
          if (target) open({ kind: "project", id: target.id });
        }}
        className={cn(
          "top-1/2 grid max-h-[calc(100dvh-2rem)] -translate-y-1/2 auto-rows-max gap-4 overflow-y-auto overscroll-contain p-5 sm:p-6",
          project && "max-w-4xl pt-3 sm:pt-4",
        )}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          restore();
        }}
      >
        {project ? (
          <ProjectPreview
            project={project}
            data={data}
            onProject={(id) => open({ kind: "project", id })}
            onReview={(item) => open({ kind: "checkpoint", item, fromPreview: true })}
          />
        ) : (
          <div>
            <DialogTitle className="type-heading">{title}</DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-14 text-text-2">
              <span>{description}</span>
              {checkpoint && (
                <time dateTime={checkpoint.since} className="text-13 tabular-nums">
                  Waiting since {formatDay(checkpoint.since)}
                </time>
              )}
            </DialogDescription>
          </div>
        )}
        {review?.kind === "choices" && (
          <fieldset disabled={change.isPending} className="grid grid-cols-2 gap-3">
            <legend className="sr-only">Title and thumbnail</legend>
            {review.options.map((opt, i) => (
              <label
                key={opt.title}
                className="grid cursor-pointer content-start gap-2 rounded-control border border-rule-strong p-2 text-14 has-checked:border-blue has-checked:bg-blue-wash"
              >
                <Frame>
                  <ArtworkSvg artwork={opt.artwork} />
                </Frame>
                <span className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="cover"
                    className="mt-1 accent-blue"
                    checked={choice === i}
                    onChange={() => setChoice(i)}
                  />
                  {opt.title}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {review?.kind === "scripts" && (
          <div>
            <ol className="divide-y divide-rule border-y border-rule">
              {review.lines.map((line, index) => (
                <li className="grid gap-1 py-3" key={line}>
                  <div className="flex justify-between gap-2">
                    <h3 className="type-label">Short {index + 1}</h3>
                    <span className="type-meta tabular-nums text-text-2">
                      ≈ {scriptEstimate(line).duration}
                    </span>
                  </div>
                  <p className="text-14">{line}</p>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-13 text-text-2">
              Times assume {SAMPLE_WORDS_PER_MINUTE} words per minute.
            </p>
          </div>
        )}
        {review?.kind === "cues" && (
          <div>
            <dl className="divide-y divide-rule border-y border-rule">
              {review.cues.map((cue) => (
                <div key={cue.time} className="grid grid-cols-[3rem_1fr] gap-3 py-4 text-14">
                  <dt className="font-medium tabular-nums">{cue.time}</dt>
                  <dd>{cue.direction}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-13 text-text-2">This cue sheet has no audio attached.</p>
          </div>
        )}
        {checkpoint && data.isSample && (
          <p className="text-13 text-text-2">Sample decisions are saved only in this browser.</p>
        )}
        {change.isError && (
          <p role="alert" className="text-14 text-red">
            {change.error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {detail.kind === "checkpoint" && detail.fromPreview ? (
            <Button
              className="h-11"
              onClick={() => {
                setChoice(undefined);
                change.reset();
                open({ kind: "project", id: detail.item.projectId });
              }}
            >
              Back to preview
            </Button>
          ) : (
            <DialogClose asChild>
              <Button className="h-11">Close</Button>
            </DialogClose>
          )}
          {project && (
            <Button asChild variant="primary" className="h-11">
              {data.isSample ? (
                <Link to="/projects">All projects</Link>
              ) : (
                <Link to="/projects/$projectId" params={{ projectId: project.id }}>
                  Open project
                </Link>
              )}
            </Button>
          )}
          {checkpoint && (
            <Button
              variant="primary"
              className="h-11"
              loading={change.isPending}
              disabled={review?.kind === "choices" && choice === undefined}
              onClick={() =>
                change.mutate(
                  {
                    type: "approve",
                    id: checkpoint.id,
                    ...(choice === undefined ? {} : { choice }),
                  },
                  {
                    onSuccess: () => {
                      setVisible(false);
                    },
                  },
                )
              }
            >
              {approval}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
