import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react";
import {
  animaticFrames,
  artDirection,
  studioProfile,
  narrationSchema,
  styleFramesSchema,
  stylePlan,
  timelineSchema,
  type Board,
  type Narration,
  type StyleFrames,
  type Timeline,
} from "@animatrix/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import type { StoryProps } from "./story-panel";
import { BoardScene, ModelProof } from "./board-scene";
import { useTimingAudio } from "./use-timing-audio";
import { VoicePlayer } from "./voice-player";

type Preview = { book: StyleFrames; timeline: Timeline; vertical: boolean };
function Animatic({
  book,
  timeline,
  vertical,
  audio,
  id,
}: { audio: Narration; id: string } & Preview) {
  const [muted, setMuted] = useState(false);
  const [wide, short] = studioProfile.animatic;
  const playback = useTimingAudio(id, audio, timeline);
  if (playback.error)
    return (
      <div role="alert">
        Couldn’t load the recording. <Button onClick={() => void playback.retry()}>Retry</Button>
      </div>
    );
  if (!playback.src) return <p role="status">Preparing the animatic…</p>;
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-13 text-text-2">
          {vertical ? short : wide} × {vertical ? wide : short} at {studioProfile.fps} fps,{" "}
          {animaticFrames(timeline.total)} frames
        </span>
        <Button
          size="sm"
          icon={muted ? <VolumeX /> : <Volume2 />}
          aria-pressed={muted}
          onClick={() => setMuted(!muted)}
        >
          {muted ? "Sound off" : "Sound on"}
        </Button>
      </div>
      <VoicePlayer
        label="Animatic"
        words={[]}
        src={playback.src}
        muted={muted}
        peaks={playback.peaks}
        duration={timeline.total}
        markers={timeline.cues.map((c) => c.time)}
        picture={(time) => (
          <div className="bg-stage">
            <BoardScene transition {...{ book, vertical, time }} total={timeline.total} />
          </div>
        )}
      />
    </div>
  );
}

const lookLabels = {
  mixed: "Mixed by scene",
  neon: "Neon lab",
  flat: "Bright flat",
  studio: "Studio",
  print: "Print",
};
function ModelSheet({ book }: { book: StyleFrames }) {
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState("Fit");
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          className={cn(field, "min-w-36 flex-1")}
          aria-label="Model"
          value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
        >
          {book.models.map((m, i) => (
            <option key={i} value={i}>
              {m.name}
            </option>
          ))}
        </select>
        <div className="flex gap-1">
          {["Fit", "100%", "15%"].map((s) => (
            <Button
              key={String(s)}
              aria-pressed={s === scale}
              variant={scale === s ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setScale(s)}
            >
              {s}
            </Button>
          ))}
        </div>
      </div>
      <p className="text-13 text-text-2">
        Check the silhouette at phone size, then inspect the details at full size.
      </p>
      <div
        className={cn(
          "grid min-w-0 gap-4",
          scale === "15%" ? "grid-cols-2" : scale === "Fit" && "sm:grid-cols-2",
        )}
      >
        {(book.look === "studio" || book.look === "print"
          ? (["studio", "print"] as const)
          : (["neon", "flat"] as const)
        ).map((look) => (
          <figure key={look} className="grid min-w-0 gap-2">
            <figcaption className="font-medium">{lookLabels[look]}</figcaption>
            <div
              className="flex min-w-0 overflow-auto bg-stage"
              tabIndex={0}
              role="region"
              aria-label={look + " proof"}
            >
              <div className={scale === "Fit" ? "w-full" : "mx-auto"}>
                <ModelProof {...{ index, look, book, scale }} />
              </div>
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}

function Review({
  project,
  step,
  action,
  onOpen,
  book,
  timeline,
  audio,
  vertical,
}: StoryProps & Preview & { audio: Narration }) {
  const [tab, setTab] = useState("Frames");
  const [position, setPosition] = useState(0);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [all, setAll] = useState(false);
  const locked = step.state === "approved";
  const busy = action.isPending;
  const keys = book.boards.filter((b) => b.keyframe);
  const frames = all ? book.boards : keys;
  const active = frames[position] ?? frames[0]!;
  const index = book.boards.indexOf(active);
  const note = notes[index] ?? active.comment;
  const changes = book.boards.filter((b) => b.review === "changes").length;
  const dirty = Object.keys(notes).some(
    (k) => notes[Number(k)] !== book.boards[Number(k)]?.comment,
  );
  const save = (review?: Board["review"], look = book.look) => {
    const boards = book.boards.map((b, i) => ({
      ...b,
      comment: notes[i] ?? b.comment,
      review: i === index && review ? review : b.review,
    }));
    action.mutate(
      {
        kind: "styleframes",
        action: "versions",
        body: { version: step.version, content: { ...book, boards, look }, note: "Frame review" },
      },
      { onSuccess: () => setNotes({}) },
    );
  };
  const approved = keys.filter((b) => b.review === "approved").length;
  return (
    <div className="grid min-w-0 gap-4 text-14">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule">
        <div className="flex gap-4">
          {["Frames", "Model sheet", "Animatic"].map((name) => (
            <button
              key={name}
              aria-pressed={name === tab}
              className={cn(
                "min-h-11 border-b-2 font-medium",
                name === tab
                  ? "border-blue text-blue"
                  : "border-transparent text-text-2 hover:text-text",
              )}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <select
          aria-label="Art direction"
          className={cn(field, "w-auto py-1 text-14")}
          value={book.look}
          disabled={busy || locked}
          onChange={(e) => save(undefined, artDirection.parse(e.target.value))}
        >
          {artDirection.options
            .filter((key) =>
              book.boards.every((b) => b.treatment) &&
              book.look !== "studio" &&
              book.look !== "print"
                ? key !== "studio" && key !== "print"
                : key !== "mixed",
            )
            .map((key) => (
              <option key={key} value={key}>
                {lookLabels[key]}
              </option>
            ))}
        </select>
      </div>
      {tab === "Animatic" ? (
        <Animatic {...{ book, timeline, vertical, audio }} id={project.id} />
      ) : tab === "Model sheet" ? (
        <ModelSheet book={book} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-13 text-text-2">
              {approved} of {keys.length} key frames approved
            </span>
            {book.boards.length > keys.length && (
              <button
                className="text-blue hover:underline"
                onClick={() => {
                  setAll(!all);
                  setPosition(0);
                }}
              >
                {all ? "Show key frames" : "All " + book.boards.length + " boards"}
              </button>
            )}
          </div>
          <div
            className={cn(
              "grid min-w-0 items-start gap-4",
              vertical && "sm:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]",
            )}
          >
            <div className="min-w-0 bg-stage">
              <BoardScene {...{ book, vertical }} total={timeline.total} time={active.start} />
            </div>
            <div className="grid min-w-0 gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-13 tabular-nums text-text-2">
                  Frame {position + 1} of {frames.length} at {active.start.toFixed(2)} s
                </span>
                <div className="flex gap-1">
                  {[-1, 1].map((n) => (
                    <Button
                      key={n}
                      size="icon-sm"
                      aria-label={n === 1 ? "Next frame" : "Previous frame"}
                      disabled={!frames[position + n]}
                      onClick={() => setPosition(position + n)}
                    >
                      {n === 1 ? <ChevronRight /> : <ChevronLeft />}
                    </Button>
                  ))}
                </div>
              </div>
              <h3 className="text-18 font-medium wrap-anywhere">{active.title}</h3>
              <p className="text-text-2 wrap-anywhere">
                {timeline.lines.find((l) => l.lineId === active.lineId)?.text}
              </p>
              {locked ? (
                <p className="wrap-anywhere">{note}</p>
              ) : (
                <>
                  <textarea
                    rows={3}
                    className={cn(field, "text-14")}
                    aria-label="Frame comment"
                    placeholder="Comment on this frame…"
                    maxLength={1000}
                    value={note}
                    disabled={busy}
                    onChange={(e) => setNotes({ ...notes, [index]: e.target.value })}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      icon={<Check />}
                      disabled={busy || active.review === "approved"}
                      onClick={() => save("approved")}
                    >
                      {active.review === "approved" ? "Approved" : "Approve frame"}
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy || !note.trim()}
                      onClick={() => save("changes")}
                    >
                      {active.review === "changes" ? "Update request" : "Request changes"}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
          <div
            className="flex min-w-0 gap-2 overflow-x-auto pb-2"
            role="group"
            aria-label="Frame strip"
          >
            {frames.map((b, i) => (
              <button
                key={b.start}
                className={cn(
                  "shrink-0 border-b-2 pb-1 text-left text-13 tabular-nums",
                  vertical ? "w-16" : "w-28",
                  b === active ? "border-blue text-blue" : "border-transparent text-text-2",
                )}
                aria-pressed={b === active}
                aria-label={"Frame " + (i + 1) + ", " + b.title + ", " + b.review}
                onClick={() => setPosition(i)}
              >
                <BoardScene
                  book={book}
                  vertical={vertical}
                  total={timeline.total}
                  time={b.start}
                  thumbnail
                />
                <span className="mt-1 flex items-center justify-between">
                  {String(i + 1).padStart(2, "0")}
                  {b.review === "approved" ? (
                    <Check className="size-3" />
                  ) : b.review === "changes" ? (
                    <span className="text-red">Edit</span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
          <p className="text-13 text-text-2 wrap-anywhere">{book.direction}</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
        {locked ? (
          <>
            <Button variant="primary" onClick={() => onOpen("scenes")}>
              Go to Animation
            </Button>
            <Button
              loading={busy}
              onClick={() =>
                action.mutate({
                  kind: "styleframes",
                  action: "reopen",
                  body: { version: step.version },
                })
              }
            >
              Return to review
            </Button>
          </>
        ) : (
          <>
            {dirty && (
              <Button variant="primary" loading={busy} onClick={() => save()}>
                Save comments
              </Button>
            )}
            {changes ? (
              <Button
                variant="primary"
                disabled={dirty}
                loading={busy}
                onClick={() =>
                  action.mutate({
                    kind: "styleframes",
                    action: "request-changes",
                    body: {
                      version: step.version,
                      note: "Revise the marked boards from their comments.",
                    },
                  })
                }
              >
                Revise {changes} {changes === 1 ? "frame" : "frames"}
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={dirty}
                loading={busy}
                onClick={() =>
                  action.mutate({
                    kind: "styleframes",
                    action: "approve",
                    body: { version: step.version },
                  })
                }
              >
                Approve look
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={busy || dirty}
              onClick={() =>
                action.mutate({
                  kind: "styleframes",
                  action: "run",
                  body: { version: step.version },
                })
              }
            >
              Generate new set
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function StylePanel(props: StoryProps) {
  const { project, step, action, onOpen } = props;
  const timing = project.steps.find((s) => s.kind === "timeline");
  const voice = project.steps.find((s) => s.kind === "voice");
  const timeline = timelineSchema.safeParse(timing?.current?.content).data;
  const audio = narrationSchema.safeParse(voice?.current?.content).data;
  const book = styleFramesSchema.safeParse(step.current?.content).data;
  if (!timeline || !audio || voice?.state !== "locked" || timing?.state !== "approved")
    return (
      <div className="grid justify-items-start gap-3 text-14">
        <p>Save timing from the locked narration first.</p>
        <Button onClick={() => onOpen("timeline")}>Open Timing</Button>
      </div>
    );
  if (!book || book.timingId !== timing.current?.id || step.state === "stale") {
    const plan = stylePlan(timeline);
    return (
      <div className="grid justify-items-start gap-4 border-y border-rule py-5 text-14">
        <strong className="text-16">
          {book ? "Timing changed. Rebuild the boards." : "Plan the look of your video"}
        </strong>
        <p className="max-w-[60ch]">
          Your Style frames model will draw the recurring subjects and stage {plan.length} boards,
          including {plan.filter((p) => p.keyframe).length} key frames. Review both looks and play
          the animatic against your recording.
        </p>
        <p className="text-13 text-text-2">
          Uses {1 + Math.ceil(plan.length / 24)} model requests before retries. Provider charges or
          local plan limits may apply.{" "}
          <Link to="/providers" search={{ tab: "steps" }} className="underline underline-offset-2">
            Check step models
          </Link>
        </p>
        <Button
          variant="primary"
          loading={action.isPending}
          onClick={() =>
            action.mutate({ kind: "styleframes", action: "run", body: { version: step.version } })
          }
        >
          Generate style frames
        </Button>
      </div>
    );
  }
  return (
    <Review {...props} {...{ book, audio, timeline }} vertical={project.brief.format === "short"} />
  );
}
