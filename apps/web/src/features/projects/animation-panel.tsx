import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Check, MessageSquarePlus, X } from "lucide-react";
import {
  animationBatches,
  animationSchema,
  describeIssue,
  fmtFrame,
  styleFramesSchema,
  studioProfile,
  timelineSchema,
  videoClock,
  type Animation,
  type AnimationBatch,
} from "@animatrix/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import type { StoryProps } from "./story-panel";

const REVIEW_LABEL: Record<AnimationBatch["review"], string> = {
  pending: "Not animated",
  review: "Ready to review",
  changes: "Changes requested",
  approved: "Approved",
};

const span = (b: Pick<AnimationBatch, "startF" | "endF">) =>
  `${fmtFrame(b.startF)}–${fmtFrame(b.endF + 1)}`;

function BatchReview({
  animation,
  batch,
  project,
  step,
  action,
}: StoryProps & { animation: Animation; batch: AnimationBatch }) {
  const video = useRef<HTMLVideoElement>(null);
  const [comments, setComments] = useState(batch.comments);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const busy = action.isPending;
  const approved = step.state === "approved";
  const dirty = JSON.stringify(comments) !== JSON.stringify(batch.comments);
  const n = batch.index + 1;
  const src = `/api/v1/workspaces/current/projects/${project.id}/animation/preview/${n}?r=${batch.revision}`;

  const save = (review: AnimationBatch["review"], then?: (version: number) => void) =>
    action.mutate(
      {
        kind: "scenes",
        action: "versions",
        body: {
          version: step.version,
          content: {
            ...animation,
            batches: animation.batches.map((b) =>
              b.index === batch.index ? { ...b, review, comments } : b,
            ),
          },
          note: review === "approved" ? `Batch ${n} approved` : `Batch ${n} review`,
        },
      },
      {
        onSuccess: (updated) =>
          then?.(updated.steps.find((s) => s.kind === "scenes")?.version ?? step.version),
      },
    );
  const addComment = () => {
    const at = video.current?.currentTime ?? 0;
    const frame = Math.max(0, batch.startF + Math.round(at * studioProfile.fps));
    setComments([...comments, { frame, text: draft.trim() }].sort((a, b) => a.frame - b.frame));
    setDraft("");
  };
  const seek = (frame: number) => {
    if (!video.current) return;
    video.current.currentTime = (frame - batch.startF) / studioProfile.fps;
    void video.current.play().catch(() => undefined);
  };

  return (
    <div className="grid min-w-0 gap-4">
      {batch.errors.length > 0 && (
        <Notice tone="error">
          The scenes still had {batch.errors.length} type{" "}
          {batch.errors.length === 1 ? "error" : "errors"}, so there’s no preview. Animate the batch
          again.
        </Notice>
      )}
      {batch.preview ? (
        <video
          ref={video}
          key={src}
          src={src}
          controls
          preload="metadata"
          playsInline
          className="aspect-video w-full bg-stage"
          aria-label={`Batch ${n} preview`}
        />
      ) : null}
      <p className="text-13 text-text-2">
        Quarter-size preview with the narration, {studioProfile.fps} fps. The final render is 4K.
      </p>

      {batch.audit.length > 0 && (
        <details className="border-y border-rule py-3 text-14">
          <summary className="cursor-pointer">
            The layout audit found {batch.audit.length}{" "}
            {batch.audit.length === 1 ? "problem" : "problems"}
          </summary>
          <ul className="mt-2 grid gap-1 text-13">
            {batch.audit.slice(0, 40).map((a, i) => (
              <li key={i} className="flex gap-3">
                <button
                  className="shrink-0 tabular-nums text-blue hover:underline"
                  onClick={() => seek(a.from)}
                >
                  {fmtFrame(a.from)}
                </button>
                <span className="min-w-0 wrap-anywhere">{describeIssue(a.issue)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {batch.summary && (
        <details className="text-14">
          <summary className="cursor-pointer text-text-2">What the animator did</summary>
          <p className="mt-2 max-w-[72ch] whitespace-pre-wrap wrap-anywhere">{batch.summary}</p>
        </details>
      )}

      <div className="grid gap-2">
        <h3 className="font-medium">Comments</h3>
        {comments.length === 0 ? (
          <p className="text-13 text-text-2">
            Pause where something needs to change and add a comment at that moment.
          </p>
        ) : (
          <ul className="grid gap-1 text-14">
            {comments.map((c, i) => (
              <li key={i} className="flex items-start gap-3">
                <button
                  className="shrink-0 tabular-nums text-blue hover:underline"
                  onClick={() => seek(c.frame)}
                >
                  {fmtFrame(c.frame)}
                </button>
                <span className="min-w-0 flex-1 wrap-anywhere">{c.text}</span>
                {!approved && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="-my-1"
                    aria-label={`Remove the comment at ${fmtFrame(c.frame)}`}
                    onClick={() => setComments(comments.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!approved && batch.preview && (
          <div className="flex flex-wrap items-start gap-2">
            <textarea
              rows={2}
              maxLength={1000}
              className={cn(field, "min-w-0 flex-1 basis-64 text-14")}
              aria-label="Comment at the current moment"
              placeholder="What should change here?"
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button icon={<MessageSquarePlus />} disabled={!draft.trim()} onClick={addComment}>
              Add at this moment
            </Button>
          </div>
        )}
      </div>

      {!approved && (batch.review === "review" || batch.review === "changes") && (
        <div className="grid gap-3 border-t border-rule pt-4">
          <textarea
            rows={2}
            maxLength={1000}
            className={cn(field, "text-14")}
            aria-label="Note for the animator"
            placeholder="Anything else for the whole batch (optional)"
            value={note}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              icon={<Check />}
              loading={busy}
              disabled={comments.length > 0 && dirty}
              onClick={() => save("approved")}
            >
              Approve batch {n}
            </Button>
            <Button
              loading={busy}
              disabled={!comments.length && !note.trim()}
              onClick={() =>
                save("changes", (version) =>
                  action.mutate({
                    kind: "scenes",
                    action: "request-changes",
                    body: {
                      version,
                      note: note.trim() || `Revise batch ${n} from the comments.`,
                    },
                  }),
                )
              }
            >
              Request changes
            </Button>
            {dirty && (
              <Button variant="ghost" loading={busy} onClick={() => save(batch.review)}>
                Save comments
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AnimationPanel(props: StoryProps) {
  const { project, step, action, onOpen } = props;
  const frames = project.steps.find((s) => s.kind === "styleframes");
  const timing = project.steps.find((s) => s.kind === "timeline");
  const timeline = timelineSchema.safeParse(timing?.current?.content).data;
  const style = styleFramesSchema.safeParse(frames?.current?.content).data;
  const stored = animationSchema.safeParse(step.current?.content).data;
  const animation =
    stored && stored.timingId === timing?.current?.id && stored.framesId === frames?.current?.id
      ? stored
      : null;
  const firstOpen = animation
    ? Math.max(
        0,
        animation.batches.findIndex((b) => b.review !== "approved"),
      )
    : 0;
  const [selected, setSelected] = useState(firstOpen);
  if (!timeline || !style || frames?.state !== "approved")
    return (
      <div className="grid justify-items-start gap-3 text-14">
        <p>Approve the look in Style frames first.</p>
        <Button onClick={() => onOpen("styleframes")}>Open Style frames</Button>
      </div>
    );
  const format = project.brief.format;
  const ranges = animationBatches(videoClock(timeline, format), format);
  const batches: Pick<AnimationBatch, "index" | "sections" | "startF" | "endF" | "review">[] =
    animation?.batches ?? ranges.map((r) => ({ ...r, review: "pending" as const }));
  const next = batches.findIndex((b) => b.review !== "approved");
  const nextBatch = batches[next];
  const current = animation?.batches[selected];
  const run = () =>
    action.mutate({ kind: "scenes", action: "run", body: { version: step.version } });
  const approved = step.state === "approved";

  return (
    <div className="grid min-w-0 gap-5 text-14">
      {!animation && (
        <div className="grid justify-items-start gap-3 border-t border-rule pt-5">
          <strong className="text-16">
            {stored ? "The timing or the look changed. Animate again." : "Animate your video"}
          </strong>
          <p className="max-w-[64ch]">
            Your Animation model writes the scenes as Remotion code from the script, the beats and
            your approved style frames, timed to every word. It works in{" "}
            {batches.length === 1 ? "one batch" : `${batches.length} batches`}, checks its own
            frames and the layout, then renders a preview for you to review.
          </p>
          <p className="text-13 text-text-2">
            A batch can take an hour or more and uses your Claude Code or Codex plan allowance.{" "}
            <Link
              to="/providers"
              search={{ tab: "steps" }}
              className="underline underline-offset-2"
            >
              Check step models
            </Link>
          </p>
        </div>
      )}

      <ol className="grid border-y border-rule" aria-label="Batches">
        {batches.map((b) => (
          <li key={b.index} className="border-b border-rule last:border-b-0">
            <button
              className={cn(
                "flex min-h-11 w-full flex-wrap items-center gap-x-4 gap-y-1 py-2 text-left",
                animation && b.index === selected ? "text-blue" : "text-text",
              )}
              aria-pressed={Boolean(animation) && b.index === selected}
              disabled={!animation}
              onClick={() => setSelected(b.index)}
            >
              <span className="font-medium">Batch {b.index + 1}</span>
              <span className="order-last min-w-0 basis-full truncate text-text-2 sm:order-none sm:flex-1 sm:basis-auto">
                {b.sections.join(", ")}
              </span>
              <span className="ml-auto tabular-nums text-text-2 sm:ml-0">{span(b)}</span>
              <span className="text-13 text-text-2 sm:w-36 sm:text-right">
                {REVIEW_LABEL[b.review]}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {animation && current && current.review !== "pending" && (
        <BatchReview
          key={`${selected}-${step.version}`}
          {...props}
          {...{ animation }}
          batch={current}
        />
      )}
      {animation && current?.review === "pending" && current.errors.length > 0 && (
        <Notice tone="error">
          Batch {current.index + 1} still had type errors after the animator’s revisions. Animate it
          again.
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
        {approved ? (
          <>
            <Button variant="primary" onClick={() => onOpen("sound")}>
              Go to Sound
            </Button>
            <Button
              loading={action.isPending}
              onClick={() =>
                action.mutate({ kind: "scenes", action: "reopen", body: { version: step.version } })
              }
            >
              Return to review
            </Button>
          </>
        ) : next < 0 && animation ? (
          <Button
            variant="primary"
            loading={action.isPending}
            onClick={() =>
              action.mutate({ kind: "scenes", action: "approve", body: { version: step.version } })
            }
          >
            Approve animation
          </Button>
        ) : nextBatch && (nextBatch.review === "pending" || !animation) ? (
          <Button
            variant="primary"
            loading={action.isPending}
            disabled={next > 0 && batches[next - 1]?.review !== "approved"}
            onClick={run}
          >
            Animate batch {next + 1}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
