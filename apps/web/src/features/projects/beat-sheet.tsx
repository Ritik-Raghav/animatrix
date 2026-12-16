import {
  beatsContentSchema,
  durationRange,
  mergeBeat,
  moveBeat,
  pacing,
  splitBeat,
  type Beat,
} from "@animatrix/shared";
import { ChevronDown, GripVertical } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import type { StoryProps } from "./story-panel";

const time = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const fields = {
  question: "Question",
  visual: "Visual metaphor",
  change: "On-screen change",
  takeaway: "What the viewer learns",
  job: "Story job",
} as const;

function Pacing({ beats }: { beats: Beat[] }) {
  const { total, gaps, starts } = pacing(beats);
  return (
    <div className="grid gap-2 tabular-nums">
      <h3 className="flex justify-between text-16 font-semibold">
        Surprises over time<span>{time(total)}</span>
      </h3>
      <svg
        className="h-7 w-full bg-panel-2"
        viewBox={`0 0 ${total} 28`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${beats.filter((b) => b.surprise).length} surprises in ${total} seconds`}
      >
        {gaps.map((g) => (
          <rect
            key={g.start}
            x={g.start}
            width={g.end - g.start}
            height={28}
            className="fill-red-wash"
          />
        ))}
        {starts.map((start, i) => (
          <line
            key={i}
            x1={start}
            x2={start}
            y1={beats[i]!.surprise ? 0 : 16}
            y2={28}
            vectorEffect="non-scaling-stroke"
            strokeWidth={beats[i]!.surprise ? 3 : 1}
            className={beats[i]!.surprise ? "stroke-red" : "stroke-rule-strong"}
          />
        ))}
      </svg>
      <p className="text-13 text-text-2" aria-live="polite">
        {gaps.length
          ? "Over 45 seconds without a surprise from " +
            gaps.map((g) => time(g.start) + " to " + time(g.end)).join(", ") +
            "."
          : "Every stretch between surprises is within 45 seconds."}
      </p>
    </div>
  );
}

export function BeatSheet({
  initial,
  onOpen,
  step,
  action,
  project,
  onDirty,
}: StoryProps & { initial: Beat[]; onDirty: (value: boolean) => void }) {
  const [beats, setBeats] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const handles = useRef<(HTMLButtonElement | null)[]>([]);
  const [original] = useState(initial);
  const dirty = beats !== original;
  const approved = step.state === "approved";
  const { starts, total } = pacing(beats);
  const [min, max] = durationRange(project.brief.format);
  const issue =
    total < min || total > max
      ? `Keep the total between ${time(min)} and ${time(max)}.`
      : !beatsContentSchema.safeParse({ beats }).success
        ? "Complete each field and use positive whole seconds. Keep text under 1,500 characters."
        : "";
  function update(next: Beat[]) {
    setBeats(next);
    onDirty(next !== original);
  }
  function move(from: number, to: number) {
    const next = moveBeat(beats, from, to);
    if (next === beats) return;
    update(next);
    setOpen(null);
    setMessage(`Moved beat ${from + 1} to position ${to + 1}.`);
    handles.current[to]?.focus();
  }
  function patch(i: number, values: Partial<Beat>) {
    update(beats.map((b, j) => (i === j ? { ...b, ...values } : b)));
  }
  return (
    <div className="grid min-w-0 gap-4">
      <Pacing beats={beats} />
      {!approved && (
        <p className="text-13 text-text-2">
          Drag the handles or use the up and down arrows. Open a beat to edit it.
        </p>
      )}
      <span role="status" className="sr-only">
        {message}
      </span>
      <ol aria-label="Story beats" className="min-w-0 divide-y divide-rule border-y border-rule">
        {beats.map((b, i) => {
          const editable = i > 0 && !approved;
          return (
            <li
              key={i}
              data-beat={i}
              className={cn("min-w-0", target === i && "bg-blue-wash", open === i && "bg-panel")}
            >
              <div className="flex items-center">
                {editable ? (
                  <button
                    type="button"
                    className="grid size-10 shrink-0 touch-none cursor-grab place-items-center text-text-2 hover:text-blue"
                    ref={(node) => {
                      handles.current[i] = node;
                    }}
                    aria-label={`Move beat ${i + 1}`}
                    onKeyDown={(e) => {
                      if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                        e.preventDefault();
                        move(i, i + (e.key === "ArrowDown" ? 1 : -1));
                      }
                    }}
                    onPointerDown={(e) => {
                      if (e.button === 0) {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setTarget(i);
                      }
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      const row = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>("[data-beat]");
                      const n = Number(row?.dataset.beat);
                      setTarget(n > 0 ? n : null);
                    }}
                    onPointerCancel={() => setTarget(null)}
                    onPointerUp={() => {
                      if (target !== null) move(i, target);
                      setTarget(null);
                    }}
                  >
                    <GripVertical className="size-4" />
                  </button>
                ) : (
                  <span className="w-10 shrink-0 text-center text-13 text-text-2">{i + 1}</span>
                )}
                <button
                  type="button"
                  aria-expanded={open === i}
                  className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 text-left"
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="text-13 tabular-nums text-text-2">{time(starts[i]!)}</span>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <span className="block font-medium">{b.question || "Untitled beat"}</span>
                    <span className="block text-13 text-text-2">
                      {b.job}
                      {b.surprise && " (surprise)"}
                    </span>
                  </span>
                  <span className="text-13 tabular-nums">{b.seconds} s</span>
                  <ChevronDown
                    className={cn("size-4 shrink-0 text-text-2", open === i && "rotate-180")}
                  />
                </button>
              </div>
              {open === i && (
                <div className="grid gap-3 px-3 pb-4 sm:pl-10">
                  {editable ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
                          <label key={k} className="grid gap-1 type-label">
                            {fields[k]}
                            <textarea
                              rows={2}
                              className={field}
                              value={b[k]}
                              maxLength={1500}
                              onChange={(e) => patch(i, { [k]: e.target.value })}
                            />
                          </label>
                        ))}
                        <label className="grid content-start gap-1 type-label">
                          Seconds
                          <input
                            type="number"
                            min={1}
                            max={840}
                            className={field}
                            value={b.seconds || ""}
                            onChange={(e) =>
                              patch(i, {
                                seconds: Math.min(
                                  840,
                                  Math.max(0, Math.trunc(Number(e.target.value))),
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-blue"
                            checked={b.surprise}
                            onChange={(e) => patch(i, { surprise: e.target.checked })}
                          />
                          Surprise
                        </label>
                        <Button
                          size="sm"
                          disabled={b.seconds < 2 || beats.length >= 100}
                          onClick={() => {
                            update(splitBeat(beats, i));
                            setOpen(i + 1);
                          }}
                        >
                          Split beat
                        </Button>
                        <Button
                          size="sm"
                          disabled={i === beats.length - 1}
                          onClick={() => update(mergeBeat(beats, i))}
                        >
                          Merge with next
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="grid gap-2 wrap-anywhere text-text-2">
                      <p>{b.visual}</p>
                      {i > 0 && (
                        <>
                          <p>{b.change}</p>
                          <p>{b.takeaway}</p>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {issue && (
        <p role="alert" className="text-red">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {approved ? (
          <>
            <Button variant="primary" onClick={() => onOpen("script")}>
              Go to Script
            </Button>
            <Button
              loading={action.isPending}
              onClick={() =>
                action.mutate({ kind: "beats", action: "reopen", body: { version: step.version } })
              }
            >
              Reopen beat sheet
            </Button>
          </>
        ) : dirty ? (
          <>
            <Button
              variant="primary"
              disabled={!!issue}
              loading={action.isPending}
              onClick={() =>
                action.mutate({
                  kind: "beats",
                  action: "versions",
                  body: { version: step.version, content: { beats } },
                })
              }
            >
              Save beats
            </Button>
            <Button
              disabled={action.isPending}
              onClick={() => {
                update(original);
                setOpen(null);
              }}
            >
              Discard edits
            </Button>
          </>
        ) : (
          step.state === "awaiting_review" && (
            <Button
              variant="primary"
              loading={action.isPending}
              onClick={() =>
                action.mutate({ kind: "beats", action: "approve", body: { version: step.version } })
              }
            >
              Approve beat sheet
            </Button>
          )
        )}
      </div>
    </div>
  );
}
