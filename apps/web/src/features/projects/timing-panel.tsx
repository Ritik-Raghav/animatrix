import {
  makeTimeline,
  narrationSchema,
  timingDefaults,
  timelineSchema,
  type Narration,
  type Timeline,
  type TimingEdits,
} from "@animatrix/shared";
import { useMemo, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import type { StoryProps } from "./story-panel";
import { VoicePlayer } from "./voice-player";
import { useTimingAudio } from "./use-timing-audio";

const stamp = (seconds: number) => seconds.toFixed(3) + " s";

export function TimingPanel(props: StoryProps) {
  const voice = props.project.steps.find((s) => s.kind === "voice");
  const audio = narrationSchema.safeParse(voice?.current?.content).data;
  if (!audio || voice?.state !== "locked")
    return (
      <div className="grid justify-items-start gap-3 py-4 text-14">
        <p>Lock the narration to see the timing of each word.</p>
        <Button onClick={() => props.onOpen("voice")}>Open Voice</Button>
      </div>
    );
  const previous = timelineSchema.safeParse(props.step.current?.content).data;
  let initial: Timeline;
  try {
    initial = makeTimeline(
      audio,
      props.project.steps.find((s) => s.kind === "script")?.current?.content,
      timingDefaults(audio, previous),
    );
  } catch {
    return (
      <p role="alert" className="text-red">
        Word timing is unavailable. Check the narration in Voice.
      </p>
    );
  }
  return <Editor {...props} audio={audio} initial={initial} />;
}

function Editor({
  project,
  onOpen,
  step,
  action,
  audio,
  initial,
}: StoryProps & { audio: Narration; initial: Timeline }) {
  const [t, setTimeline] = useState(initial);
  const [row, setRow] = useState(0);
  const [index, setIndex] = useState(0);
  const [jump, setJump] = useState(0);
  const [name, setName] = useState("");
  const [fps, setFps] = useState(60);
  const { edits, lines, cues } = t;
  const line = lines[row]!;
  const word = line.words[index];
  const { lineId } = line;
  const start = line.start + (word?.s ?? 0);
  const preview = useTimingAudio(project.id, audio, t);
  const words = useMemo(
    () =>
      lines.flatMap((l) => l.words.map((w) => ({ w: w.w, s: l.start + w.s, e: l.start + w.e }))),
    [lines],
  );
  const dirty = !step.current || JSON.stringify(edits) !== JSON.stringify(initial.edits);
  const duplicate = cues.some((c) => c.name === name.trim());
  function change(values: Partial<TimingEdits>) {
    setTimeline(
      makeTimeline(audio, project.steps.find((s) => s.kind === "script")?.current?.content, {
        ...edits,
        ...values,
      }),
    );
  }
  function select(i: number, j: number) {
    setRow(i);
    setIndex(j);
    setJump((n) => n + 1);
    setName("");
  }
  function seek(time: number) {
    const i = Math.max(
      0,
      lines.findLastIndex((l) => l.start <= time),
    );
    setRow(i);
    setIndex(
      Math.max(
        0,
        lines[i]!.words.findLastIndex((w) => w.s + lines[i]!.start <= time),
      ),
    );
    setName("");
  }
  function edge(which: "s" | "e", label: string) {
    if (!word) return null;
    const min = which === "s" ? (line.words[index - 1]?.e ?? 0) : word.s + 0.001;
    const max = which === "s" ? word.e - 0.001 : (line.words[index + 1]?.s ?? line.duration);
    const button = (amount: number) => {
      const value = Math.round((word[which] + amount) * 1000) / 1000;
      return (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={label + (amount < 0 ? " earlier" : " later") + " by 10 milliseconds"}
          disabled={value < min || value > max}
          onClick={() => {
            const next = { lineId, index, s: word.s, e: word.e, [which]: value };
            change({
              nudges: [
                ...edits.nudges.filter((n) => n.lineId !== lineId || n.index !== index),
                next,
              ],
            });
            setJump((n) => n + 1);
          }}
        >
          {amount < 0 ? <Minus /> : <Plus />}
        </Button>
      );
    };
    return (
      <div className="flex items-center gap-1">
        <span className="text-text-2">{label}</span>
        {button(-0.01)}
        <span className="tabular-nums">{stamp(line.start + word[which])}</span>
        {button(0.01)}
      </div>
    );
  }
  function pause(
    label: string,
    value: number | null,
    update: (value: number | null) => void,
    max = 10,
  ) {
    return (
      <label className="grid gap-1 text-13 text-text-2">
        {label}
        <input
          type="number"
          className={cn(field, "w-full tabular-nums")}
          min={0}
          max={max}
          step={0.05}
          value={value ?? ""}
          placeholder="Original"
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            if (!e.target.value) update(null);
            else if (n >= 0 && n <= max) update(n);
          }}
        />
      </label>
    );
  }
  return (
    <div className="grid min-w-0 gap-4 text-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-text-2">
          {lines.length} lines, {words.length} words
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <a
            className="text-blue hover:underline"
            download="timeline.json"
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify(t, null, 2))
            }
          >
            Download JSON
          </a>
          <Button
            variant="primary"
            disabled={!dirty}
            loading={action.isPending}
            onClick={() =>
              action.mutate({
                kind: "timeline",
                action: "versions",
                body: { version: step.version, content: edits, note: "Updated timing" },
              })
            }
          >
            Save timing
          </Button>
        </div>
      </div>
      {preview.error ? (
        <div role="alert">
          Couldn’t load the adjusted audio.{" "}
          <Button onClick={() => void preview.retry()}>Retry</Button>
        </div>
      ) : preview.src ? (
        <VoicePlayer
          key={jump + ":" + (typeof preview.src === "string" ? "master" : "preview")}
          src={preview.src}
          label="Narration"
          start={start}
          duration={t.total}
          peaks={preview.peaks}
          words={words}
          markers={cues.map((c) => c.time)}
          onSeek={seek}
        />
      ) : (
        <p role="status">Preparing audio…</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1">
          <select
            aria-label="Script line"
            className={cn(field, "w-full")}
            value={row}
            onChange={(e) => select(Number(e.target.value), 0)}
          >
            {lines.map((l, i) => (
              <option key={l.id} value={i}>
                {i + 1}. {l.text.slice(0, 65)}
              </option>
            ))}
          </select>
        </label>
        <select
          aria-label="Frame rate"
          className={cn(field, "w-auto")}
          value={fps}
          onChange={(e) => setFps(Number(e.target.value))}
        >
          <option value="30">30 fps</option>
          <option value="60">60 fps</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Select a word">
        {line.words.map((w, i) => (
          <button
            key={i}
            aria-pressed={i === index}
            onClick={() => select(row, i)}
            className={cn(
              "min-h-9 rounded-chip px-2 text-16 wrap-anywhere hover:bg-panel-2",
              i === index && "bg-blue-wash text-blue",
              cues.some((c) => c.lineId === lineId && c.index === i) &&
                "underline decoration-red underline-offset-4",
            )}
          >
            {w.w}
          </button>
        ))}
        {!word && <p>No words were aligned for this line.</p>}
      </div>
      {word && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-rule py-2 text-13">
            {edge("s", "Start")}
            {edge("e", "End")}
            <span className="tabular-nums text-text-2">Frame {Math.round(start * fps)}</span>
          </div>
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || duplicate) return;
              change({ cues: [...edits.cues, { name: name.trim(), lineId, index }] });
              setName("");
            }}
          >
            <label className="font-medium" htmlFor="cue-name">
              Cue on “{word.w}”
            </label>
            <div className="flex gap-2">
              <input
                className={cn(field, "min-w-0 flex-1")}
                id="cue-name"
                maxLength={80}
                value={name}
                placeholder={line.id + ":" + word.w}
                onChange={(e) => setName(e.target.value)}
              />
              <Button type="submit" disabled={!name.trim() || duplicate}>
                Add cue
              </Button>
            </div>
            {duplicate && (
              <p role="alert" className="text-red">
                Choose a different cue name.
              </p>
            )}
          </form>
        </>
      )}
      <div className="grid gap-2">
        <h3 className="font-medium">Cue sheet</h3>
        {!cues.length && (
          <p className="text-13 text-text-2">
            Select a word to mark where a visual or sound should start.
          </p>
        )}
        {cues.map((c) => (
          <div key={c.name} className="flex items-center gap-2 border-b border-rule py-1">
            <button
              className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 py-2 text-left text-blue hover:underline"
              onClick={() =>
                select(
                  lines.findIndex((l) => l.lineId === c.lineId),
                  c.index,
                )
              }
            >
              <span className="wrap-anywhere">{c.name}</span>
              <span className="text-13 tabular-nums text-text-2">
                {c.line}:{c.word}, {stamp(c.time)}, frame {Math.round(c.time * fps)}
              </span>
            </button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={"Remove cue " + c.name}
              onClick={() => change({ cues: edits.cues.filter((x) => x.name !== c.name) })}
            >
              <X />
            </Button>
          </div>
        ))}
      </div>
      <details className="border-t border-rule pt-3">
        <summary className="cursor-pointer font-medium">Pauses and holds</summary>
        <p className="my-3 text-13 text-text-2">
          Leave gaps blank to keep the recording’s pauses. Standard gaps are 0.35 seconds between
          lines and 0.9 between sections.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {pause("Between lines (s)", edits.lineGap, (n) => change({ lineGap: n }))}
          {pause("Between sections (s)", edits.sectionGap, (n) => change({ sectionGap: n }))}
          {pause(
            "Hold after line " + (row + 1) + " (s)",
            edits.holds[lineId] ?? null,
            (n) => {
              const holds = { ...edits.holds };
              if (n) holds[lineId] = n;
              else delete holds[lineId];
              change({ holds });
            },
            30,
          )}
        </div>
      </details>
      {!dirty && (
        <Button className="justify-self-start" onClick={() => onOpen("styleframes")}>
          Go to Style frames
        </Button>
      )}
    </div>
  );
}
