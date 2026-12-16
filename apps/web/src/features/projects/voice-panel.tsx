import {
  fmt,
  narrationSchema,
  narrationWarnings,
  paragraphs,
  scriptContentSchema,
  type NarrationRequest,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { voiceSetupQuery } from "../providers/voice-api";
import type { StoryProps } from "./story-panel";
import { VoiceSource } from "./voice-source";
import { VoicePlayer } from "./voice-player";

export function VoicePanel({ step, project, action, onOpen }: StoryProps) {
  const setup = useQuery(voiceSetupQuery);
  const [takes, setTakes] = useState(5);
  const [index, setIndex] = useState(0);
  const [compare, setCompare] = useState("");
  const [playing, setPlaying] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const script = project.steps.find((s) => s.kind === "script");
  const source = scriptContentSchema.safeParse(script?.current?.content).data;
  if (!source || script?.state !== "locked")
    return (
      <div>
        <p>Lock your script before recording narration.</p>
        <Button onClick={() => onOpen("script")}>Open script</Button>
      </div>
    );
  const audio = narrationSchema.safeParse(step.current?.content).data;
  const voice = setup.data?.voice;
  const locked = step.state === "locked";
  const busy = action.isPending;
  const run = (narration: NarrationRequest) =>
    action.mutate({ kind: "voice", action: "run", body: { version: step.version, narration } });
  const groups = paragraphs(source.lines);
  const settings = (
    <label className="flex items-center gap-2 text-14">
      Takes
      <select
        aria-label="Takes"
        className="h-9 rounded-control border border-rule-strong bg-panel-2 px-2"
        value={takes}
        onChange={(e) => setTakes(Number(e.target.value))}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <option key={i}>{i + 1}</option>
        ))}
      </select>
    </label>
  );
  const generate = (
    <VoiceSource
      key={script.current?.id}
      projectId={project.id}
      lines={source.lines}
      busy={busy}
      submit={(recordingIds) => run({ mode: "recording", recordingIds })}
    >
      <div className="grid gap-4 pb-3 text-14">
        {setup.isPending ? (
          <p role="status">Loading voice…</p>
        ) : setup.isError ? (
          <Button onClick={() => void setup.refetch()}>Retry loading voice</Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-16">{voice?.voiceName ?? "Choose a default voice"}</strong>
              <Link className="text-blue hover:underline" to="/providers" search={{ tab: "voice" }}>
                {voice ? "Voice settings" : "Choose voice"}
              </Link>
            </div>
            {voice && (
              <>
                <p className="max-w-[60ch]">
                  {groups.length} paragraphs from {source.lines.length} locked lines. Each take is
                  checked for accuracy, pace, pauses and vocal effort. Paragraphs with no passing
                  take get up to six extra attempts.
                </p>
                {voice.provider !== "qwenLocal" && (
                  <p>This uses your paid voice provider, including retries.</p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {settings}
                  <Button
                    variant="primary"
                    loading={busy}
                    onClick={() => run({ mode: "generate", takes })}
                  >
                    Generate narration
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </VoiceSource>
  );
  if (!audio || audio.scriptId !== script.current?.id)
    return (
      <>
        {generate}
        <ol>
          {groups.map((group) => (
            <li key={group[0]!.id} className="grid gap-1 border-t border-rule py-3">
              <span className="text-13 text-text-2">{group[0]!.section}</span>
              <p className="text-16 leading-relaxed wrap-anywhere">
                {group.map((l) => l.text).join(" ")}
              </p>
            </li>
          ))}
        </ol>
      </>
    );
  const line = audio.lines[index]!;
  const track =
    audio.tracks.find((t) => t.replacement && t.lineIds.includes(line.id)) ??
    audio.tracks.find((t) => t.lineIds.includes(line.id))!;
  const a = track.takes.find((t) => t.id === track.selected)!;
  const b =
    track.takes.find((t) => t.id === compare && t.id !== a.id) ??
    track.takes.find((t) => t.id !== a.id);
  const active = track.takes.find((t) => t.id === playing);
  const issues = Object.entries(narrationWarnings(audio));
  const url = "/api/v1/workspaces/current/projects/" + project.id + "/voice/audio/";
  const master = audio.lines.flatMap((l) =>
    l.words.map((w) => ({ w: w.w, s: w.s + l.start, e: w.e + l.start })),
  );
  return (
    <div className="grid min-w-0 gap-4 text-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          <strong>{audio.voice.voiceName}</strong> reads {audio.lines.length} lines in{" "}
          {fmt(audio.duration)}
        </span>
        {locked ? (
          <div className="flex flex-wrap gap-2">
            <Button
              loading={busy}
              onClick={() =>
                // design-lint-allow filler-copy: API action for removing a narration lock.
                action.mutate({ kind: "voice", action: "unlock", body: { version: step.version } })
              }
            >
              Remove voice lock
            </Button>
            <Button variant="primary" onClick={() => onOpen("timeline")}>
              Go to Timing
            </Button>
          </div>
        ) : step.state === "approved" ? (
          <Button
            onClick={() =>
              action.mutate({ kind: "voice", action: "reopen", body: { version: step.version } })
            }
          >
            Return to review
          </Button>
        ) : step.state === "awaiting_review" ? (
          <Button
            variant="primary"
            loading={busy}
            disabled={issues.some(([id]) => !reasons[id]?.trim())}
            onClick={() =>
              action.mutate({
                kind: "voice",
                action: "approve",
                body: { version: step.version, reasons },
              })
            }
          >
            Approve and lock
          </Button>
        ) : null}
      </div>
      <VoicePlayer
        key={audio.buildId + playing + index}
        label={active ? "Take " + (track.takes.indexOf(active) + 1) : "Master narration"}
        src={url + (active ? active.id + ".wav" : "narration.wav") + "?v=" + audio.buildId}
        duration={active?.duration ?? audio.duration}
        peaks={active?.peaks ?? audio.peaks}
        words={active?.words ?? master}
        start={active ? 0 : line.start}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={!active ? "primary" : "secondary"}
          onClick={() => setPlaying("")}
        >
          Master
        </Button>
        {[a, b].map(
          (t, i) =>
            t && (
              <Button
                size="sm"
                key={t.id}
                variant={active === t ? "primary" : "secondary"}
                onClick={() => setPlaying(t.id)}
              >
                {i ? "B" : "A"} / Take {track.takes.indexOf(t) + 1}
              </Button>
            ),
        )}
        <a
          className="ml-auto text-13 text-blue hover:underline"
          href={url + "narration.mp3"}
          download
        >
          Download MP3
        </a>
      </div>
      {issues.map(([id, messages]) => {
        const lineId = audio.tracks.find((t) => t.selected === id)?.lineIds[0] ?? id;
        const i = audio.lines.findIndex((l) => l.id === lineId);
        return (
          <div className="grid gap-2 border-l-2 border-red pl-3" key={id}>
            <button
              className="text-left wrap-anywhere hover:underline"
              onClick={() => {
                setIndex(i);
                setPlaying("");
              }}
            >
              Line {i + 1}, {messages.map((m) => m.replace(/^[a-f0-9-]{36}: /, "")).join(", ")}
            </button>
            {locked ? (
              <p>{audio.overrides?.[id]}</p>
            ) : (
              <input
                aria-label={"Override reason for line " + (i + 1)}
                placeholder="Why keep this take?"
                maxLength={200}
                className={field}
                value={reasons[id] ?? ""}
                onChange={(e) => setReasons({ ...reasons, [id]: e.target.value })}
              />
            )}
          </div>
        );
      })}
      <div className="grid min-w-0 gap-2">
        <label className="grid min-w-0 gap-2 font-medium">
          Script line
          <select
            className="h-10 w-full min-w-0 rounded-control border border-rule-strong bg-panel-2 px-2 font-normal"
            value={index}
            onChange={(e) => {
              setIndex(Number(e.target.value));
              setPlaying("");
              setCompare("");
            }}
          >
            {source.lines.map((l, i) => (
              <option key={l.id} value={i}>
                {i + 1}. {l.section}, {l.text.slice(0, 56)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-16 leading-relaxed wrap-anywhere">{source.lines[index]?.text}</p>
        <div className="flex flex-wrap items-center gap-2 text-13 text-text-2">
          <span className="mr-auto">
            {track.replacement ? "Line replacement" : "Paragraph"} with {track.lineIds.length}{" "}
            {track.lineIds.length === 1 ? "line" : "lines"}
          </span>
          {!locked && audio.voice.provider !== "recording" && (
            <>
              {settings}
              <Button loading={busy} onClick={() => run({ mode: "redo", lineId: line.id, takes })}>
                Regenerate line
              </Button>
            </>
          )}
        </div>
      </div>
      <table className="w-full table-fixed text-left text-13 tabular-nums">
        <caption className="sr-only">Compare paragraph takes</caption>
        <thead className="text-text-2">
          <tr>
            {["Take", "Time", "Pace", "Checks"].map((h) => (
              <th className="border-b border-rule py-2 font-medium" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {track.takes.map((t, i) => (
            <tr key={t.id} className={cn("border-b border-rule", active === t && "bg-blue-wash")}>
              <td>
                <button
                  className="min-h-11 px-2 text-blue hover:underline"
                  aria-label={"Listen to take " + (i + 1)}
                  onClick={() => {
                    if (t !== a) setCompare(t.id);
                    setPlaying(t.id);
                  }}
                >
                  {i + 1} {a === t ? "A" : b === t ? "B" : ""}
                </button>
              </td>
              <td>{t.duration.toFixed(1)} s</td>
              <td>{Math.round(t.wordsPerSec * 60)} wpm</td>
              <td className={cn(!t.pass && "text-red")}>{t.pass ? "Passed" : "Review"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {active && (
        <div className="grid gap-2 wrap-anywhere">
          <p>
            <strong>Transcript</strong> {active.transcript}
          </p>
          <p className="text-13 text-text-2">
            {(active.wer * 100).toFixed(1)}% word error, {active.longestPause.toFixed(2)} s longest
            pause, {active.health.sampleRate / 1000} kHz
          </p>
          <p>
            {[
              ...active.mismatch,
              ...active.drawl.issues,
              ...active.effort.issues,
              ...active.lineIssues,
              ...active.health.issues,
            ]
              .map((m) => m.replace(/^[a-f0-9-]{36}: /, ""))
              .join(", ")}
          </p>
          {!locked && active !== a && (
            <Button
              className="justify-self-start"
              loading={busy}
              onClick={() => run({ mode: "pick", takeId: active.id })}
            >
              Use this take
            </Button>
          )}
        </div>
      )}
      {!locked && (
        <details>
          <summary className="cursor-pointer text-text-2">Create a new version</summary>
          {generate}
        </details>
      )}
    </div>
  );
}
