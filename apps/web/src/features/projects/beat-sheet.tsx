import {
  beatsContentSchema,
  finalSeconds,
  fixedBeats,
  GENRES,
  isSurprise,
  JOBS,
  lengthNote,
  mergeBeat,
  moveBeat,
  pacing,
  splitBeat,
  videoSpec,
  type LintRules,
  type Beat,
  type BeatsContent,
} from "@animatrix/shared";
import { ChevronDown, GripVertical } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { Notice } from "../providers/components/notice";
import type { StoryProps } from "./story-panel";

const time = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const fields = {
  question: "Question raised",
  visual: "Picture (the visual metaphor)",
  change: "What changes on screen",
  takeaway: "What the viewer understands",
  onScreen: "On-screen text",
} as const;

function Pacing({ beats, rules }: { beats: Beat[]; rules: LintRules }) {
  const { pulse } = rules;
  const { total, gaps, starts } = pacing(beats, rules);
  const strong = (b: Beat) => (pulse ? b.jobs.some((j) => pulse.jobs.includes(j)) : isSurprise(b));
  const surprises = !pulse || pulse.word === "surprise";
  const count = beats.filter(strong).length;
  const heroes = beats.filter((b) => b.hero).length;
  const tooLong = gaps.filter((g) => g.severity === "error").length;
  const longest = gaps.reduce((a, g) => (g.end - g.start > a.end - a.start ? g : a), gaps[0]!);
  return (
    <div className="grid gap-2 tabular-nums">
      <h3 className="flex justify-between text-16 font-semibold">
        {surprises ? "Surprises over time" : "Pace over time"}
        <span>{time(total)}</span>
      </h3>
      <svg
        className="h-7 w-full bg-panel-2"
        viewBox={`0 0 ${Math.max(1, total)} 28`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${count} ${surprises ? "surprises" : "strong moments"} in ${total} seconds`}
      >
        {gaps.map((g) => (
          <rect
            key={g.start}
            x={g.start}
            width={g.end - g.start}
            height={28}
            className={g.severity === "error" ? "fill-red-wash" : "fill-amber-wash"}
          />
        ))}
        {starts.map((start, i) => (
          <line
            key={i}
            x1={start}
            x2={start}
            y1={strong(beats[i]!) ? 0 : 16}
            y2={28}
            vectorEffect="non-scaling-stroke"
            strokeWidth={strong(beats[i]!) ? 3 : 1}
            className={strong(beats[i]!) ? "stroke-red" : "stroke-rule-strong"}
          />
        ))}
      </svg>
      <p className="text-13 text-text-2" aria-live="polite">
        {pulse &&
          (gaps.length ? (
            <>
              {gaps.length} {gaps.length === 1 ? "stretch runs" : "stretches run"} over {pulse.warn}{" "}
              seconds without a {pulse.word}
              {tooLong ? `, ${tooLong} of them over ${pulse.error}` : ""}; the longest is{" "}
              {time(longest.end - longest.start)}, from {time(longest.start)}. The rule: every 30 to{" "}
              {pulse.warn} seconds, never over {pulse.error}.{" "}
            </>
          ) : (
            `A ${pulse.word} at least every ${pulse.warn} seconds. `
          ))}
        {heroes} thumbnail {heroes === 1 ? "shot" : "shots"} (★)
        {heroes < Math.floor(total / 60)
          ? ` in ${Math.round(total / 60)} minutes; the rule is at least one a minute.`
          : "."}
      </p>
    </div>
  );
}

function VisualLanguage({ rules }: { rules: BeatsContent["visualLanguage"] }) {
  if (!rules.length) return null;
  return (
    <details className="border-y border-rule py-3">
      <summary className="cursor-pointer text-16 font-semibold">Visual language</summary>
      <dl className="mt-3 grid gap-2 text-14 sm:grid-cols-[minmax(8rem,auto)_1fr] sm:gap-x-4">
        {rules.map((r) => (
          <div key={r.element} className="contents">
            <dt className="font-medium">{r.element}</dt>
            <dd className="text-text-2">{r.rule}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function BeatSheet({
  initial,
  onOpen,
  step,
  action,
  project,
  onDirty,
}: StoryProps & { initial: BeatsContent; onDirty: (value: boolean) => void }) {
  const [beats, setBeats] = useState(initial.beats);
  const [open, setOpen] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const handles = useRef<(HTMLButtonElement | null)[]>([]);
  const [original] = useState(initial.beats);
  const dirty = beats !== original;
  const approved = step.state === "approved";
  const { starts, total } = pacing(beats);
  const fixed = fixedBeats(beats);
  const { endScreen } = videoSpec(project.brief);
  const final = finalSeconds(total, project.brief);
  const length = lengthNote(final, project.brief);
  const issue = !beatsContentSchema.safeParse({ ...initial, beats }).success
    ? "Complete each field, give each beat a job and use positive whole seconds. Keep text under 1,500 characters."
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
      <VisualLanguage rules={initial.visualLanguage} />
      <Pacing beats={beats} rules={GENRES[project.brief.genre].lint} />
      {!approved && (
        <p className="text-13 text-text-2">
          The cold open is your hook, line for line. Drag the handles or use the up and down arrows
          to reorder the rest. Open a beat to edit it.
        </p>
      )}
      <span role="status" className="sr-only">
        {message}
      </span>
      <ol aria-label="Story beats" className="min-w-0 border-y border-rule">
        {beats.map((b, i) => {
          const editable = i >= fixed && !approved;
          const act = b.act && b.act !== beats[i - 1]?.act ? b.act : null;
          return (
            <li
              key={i}
              data-beat={i}
              className={cn(
                "min-w-0 border-rule",
                i > 0 && "border-t",
                target === i && "bg-blue-wash",
                open === i && "bg-panel",
              )}
            >
              {act && <h4 className="px-3 pb-1 pt-4 text-14 font-semibold sm:pl-10">{act}</h4>}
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
                      setTarget(n >= fixed ? n : null);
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
                    <span className="block font-medium">
                      {b.line ?? (b.question || "Untitled beat")}
                    </span>
                    <span className="block text-13 text-text-2">
                      {b.jobs.join(", ")}
                      {b.onScreen && `. On screen: ${b.onScreen}`}
                    </span>
                  </span>
                  {b.hero && (
                    <span className="text-14 text-amber" title="Thumbnail shot">
                      ★<span className="sr-only">Thumbnail shot</span>
                    </span>
                  )}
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
                        <label className="grid gap-1 type-label sm:col-span-2">
                          Act
                          <input
                            className={field}
                            value={b.act}
                            maxLength={160}
                            onChange={(e) => patch(i, { act: e.target.value })}
                          />
                        </label>
                        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
                          <label key={k} className="grid gap-1 type-label">
                            {fields[k]}
                            <textarea
                              rows={2}
                              className={field}
                              value={b[k]}
                              maxLength={k === "onScreen" ? 300 : 1500}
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
                      <fieldset className="grid gap-2">
                        <legend className="type-label">Job</legend>
                        <div className="flex flex-wrap gap-x-4 gap-y-2 text-14">
                          {JOBS.map((j) => (
                            <label key={j} className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                className="size-4 accent-blue"
                                checked={b.jobs.includes(j)}
                                onChange={(e) =>
                                  patch(i, {
                                    jobs: e.target.checked
                                      ? JOBS.filter((x) => x === j || b.jobs.includes(x))
                                      : b.jobs.filter((x) => x !== j),
                                  })
                                }
                              />
                              {j}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-14">
                          <input
                            type="checkbox"
                            className="size-4 accent-blue"
                            checked={b.hero}
                            onChange={(e) => patch(i, { hero: e.target.checked })}
                          />
                          Thumbnail shot (★)
                        </label>
                        <Button
                          size="sm"
                          disabled={b.seconds < 2 || beats.length >= 120}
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
                    <dl className="grid gap-2 wrap-anywhere text-14 sm:grid-cols-2">
                      {b.line && (
                        <div className="sm:col-span-2">
                          <dt className="type-label text-text-2">Question raised</dt>
                          <dd>{b.question}</dd>
                        </div>
                      )}
                      {(["visual", "change", "takeaway", "onScreen"] as const)
                        .filter((k) => b[k] && !(k === "change" && b.change === b.visual))
                        .map((k) => (
                          <div key={k}>
                            <dt className="type-label text-text-2">{fields[k]}</dt>
                            <dd>{b[k]}</dd>
                          </div>
                        ))}
                    </dl>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-13 tabular-nums text-text-2">
        About {time(final)} in total{endScreen > 0 && `, with the ${endScreen}-second end screen`}.
        The locked voice sets the real times.
      </p>
      {length && <Notice>{length}</Notice>}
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
                  body: { version: step.version, content: { ...initial, beats } },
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
