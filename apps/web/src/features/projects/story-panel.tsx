import {
  GENRES,
  hookLabel,
  lintHook,
  videoSpec,
  hooksContentSchema,
  type Hook,
  beatsContentSchema,
  researchContentSchema,
  type StepView,
  type StepKind,
  type ProjectView,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Play, Square } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import { field } from "../providers/components/add-key-dialog";
import { useVoicePreview } from "../providers/use-voice-preview";
import { voiceSetupQuery } from "../providers/voice-api";
import type { useStepAction } from "./project-api";
import { BeatSheet } from "./beat-sheet";

type Brief = ProjectView["brief"];
const checkHook = (hook: Hook, wpm: number, brief: Brief) =>
  lintHook(hook, wpm, brief, GENRES[brief.genre].lint);

export type StoryProps = {
  step: StepView;
  project: ProjectView;
  action: ReturnType<typeof useStepAction>;
  onOpen: (kind: StepKind) => void;
};

const clock = (t: number) => Math.floor(t / 60) + ":" + String(Math.round(t % 60)).padStart(2, "0");

function HookDetail({ hook, wpm, brief }: { hook: Hook; wpm: number; brief: Brief }) {
  const { findings } = checkHook(hook, wpm, brief);
  return (
    <div className="grid gap-4 pb-1 pt-3 text-14">
      {hook.promise && (
        <p>
          <span className="type-label text-text-2">Promise </span>
          {hook.promise}
        </p>
      )}
      <ol className="grid gap-3">
        {hook.lines.map((l, i) => (
          <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-2">
            <span className="text-13 tabular-nums text-text-2">
              s{String(i + 1).padStart(2, "0")}
            </span>
            <span className="grid gap-0.5">
              <span className="font-medium">{l.text}</span>
              <span className="text-13 text-text-2">{l.visual}</span>
              <span className="text-12 text-text-2">Job: {l.jobs.join(", ")}</span>
            </span>
          </li>
        ))}
      </ol>
      {(hook.why || hook.risk) && (
        <dl className="grid gap-4 sm:grid-cols-2">
          {hook.why && (
            <div>
              <dt className="type-label text-text-2">Why it works</dt>
              <dd className="mt-1">{hook.why}</dd>
            </div>
          )}
          {hook.risk && (
            <div>
              <dt className="type-label text-text-2">Risk</dt>
              <dd className="mt-1">{hook.risk}</dd>
            </div>
          )}
        </dl>
      )}
      {findings.length > 0 && (
        <ul className="grid gap-1 border-l-2 border-amber pl-3 text-13">
          {findings.map((f) => (
            <li key={f.id}>
              <span className={f.severity === "error" ? "text-red" : "text-text-2"}>
                {f.severity === "error" ? "Error" : "Warning"}
                {f.line ? `, line ${f.line}` : ""}:
              </span>{" "}
              {f.code} {f.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HookList({ step, action, onOpen, project }: StoryProps) {
  const voice = useQuery(voiceSetupQuery);
  const preview = useVoicePreview();
  const name = useId();
  const [selected, setSelected] = useState(step.current?.choice ?? 0);
  const parsed = hooksContentSchema.safeParse(step.current?.content);
  if (!parsed.success) return <p role="alert">This version can’t be read. Write another set.</p>;
  const { hooks, wpm } = parsed.data;
  const { brief } = project;
  const { claim } = GENRES[brief.genre].lint;
  const approved = step.state === "approved";
  const saved = voice.data?.voice;
  const chosen = hooks[selected] ?? hooks[0]!;
  return (
    <div className="grid gap-4">
      <p className="text-13 text-text-2">
        Each is checked like the script, at {wpm} words per minute. The one you pick opens the beat
        sheet and the script as written.
      </p>
      <fieldset className="min-w-0 border-y border-rule">
        <legend className="sr-only">Cold opens</legend>
        <ol className="divide-y divide-rule">
          {hooks.map((hook, i) => {
            const on = selected === i;
            const { findings, firstSurprise, end } = checkHook(hook, wpm, brief);
            const errors = findings.filter((f) => f.severity === "error").length;
            return (
              <li key={i} className={cn(on && "bg-blue-wash")}>
                <label
                  className={cn(
                    "grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 border-l-2 px-3 py-3.5 sm:px-4",
                    on ? "border-blue" : "border-transparent",
                    !approved && "cursor-pointer",
                    !approved && !on && "hover:bg-panel-2",
                  )}
                >
                  <input
                    type="radio"
                    className="mt-1 size-4 accent-blue"
                    name={name}
                    checked={on}
                    disabled={approved && !on}
                    onChange={() => {
                      preview.stop();
                      setSelected(i);
                    }}
                  />
                  <span className="grid min-w-0 gap-1 wrap-anywhere">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="type-label text-text-2">
                        {hookLabel(hook.type, brief.genre)}
                      </span>
                      {approved && step.current?.choice === i && <Chip tone="done">Chosen</Chip>}
                    </span>
                    {/* Open, the hook's lines are listed in full below. */}
                    {!on && <span className="text-16 font-semibold">{hook.lines[0]!.text}</span>}
                    <span className="text-13 tabular-nums text-text-2">
                      {firstSurprise === null
                        ? `No line is tagged ${claim.jobs.join(" or ")}`
                        : `The ${claim.word === "surprise" ? "claim" : claim.word} lands at ${clock(firstSurprise)}`}
                      {`, the title card at ${clock(end)}, with `}
                      {errors ? (
                        <span className="text-red">
                          {errors} checker {errors === 1 ? "error" : "errors"}
                        </span>
                      ) : (
                        "no checker errors"
                      )}
                      .
                    </span>
                  </span>
                </label>
                {on && (
                  <div className="pb-3 pl-[3.25rem] pr-3 sm:pr-4">
                    <HookDetail hook={hook} wpm={wpm} brief={brief} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {approved ? (
          <>
            <Button variant="primary" onClick={() => onOpen("beats")}>
              Go to Beat sheet
            </Button>
            <Button
              loading={action.isPending}
              onClick={() =>
                action.mutate({ kind: "hooks", action: "reopen", body: { version: step.version } })
              }
            >
              Change hook
            </Button>
          </>
        ) : (
          step.state === "awaiting_review" && (
            <Button
              variant="primary"
              loading={action.isPending}
              onClick={() => {
                preview.stop();
                action.mutate({
                  kind: "hooks",
                  action: "approve",
                  body: { version: step.version, choice: selected },
                });
              }}
            >
              Use this hook
            </Button>
          )
        )}
        {voice.isPending ? (
          <span role="status" className="text-13">
            Loading voice…
          </span>
        ) : voice.isError ? (
          <Button onClick={() => void voice.refetch()}>Retry voice setup</Button>
        ) : saved ? (
          <Button
            icon={preview.state ? <Square /> : <Play />}
            onClick={() =>
              preview.state
                ? preview.stop()
                : void preview.play({
                    ...saved,
                    text: chosen.lines
                      .map((l) => l.text)
                      .join(" ")
                      .slice(0, 1000),
                  })
            }
          >
            {preview.state?.phase === "loading"
              ? "Cancel preview"
              : preview.state
                ? "Stop preview"
                : "Listen with " + saved.voiceName}
          </Button>
        ) : (
          <Link
            className="text-14 text-blue hover:underline"
            to="/providers"
            search={{ tab: "voice" }}
          >
            Choose a voice to listen
          </Link>
        )}
      </div>
    </div>
  );
}

export function StoryPanel(props: StoryProps) {
  const { project, step, action } = props;
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const hooks = step.kind === "hooks";
  const research = researchContentSchema.safeParse(
    project.steps.find((s) => s.kind === "research")?.current?.content,
  );
  const facts = research.data?.facts ?? [];
  const usable = facts.filter((f) => !f.disputed).length;
  const verified = facts.filter((f) => !f.disputed && f.verifiedBy !== "unverified").length;
  const beats = beatsContentSchema.safeParse(step.current?.content);
  return (
    <div className="grid min-w-0 gap-4 text-14">
      {!step.current && (
        <div className="grid gap-2 border-y border-rule py-4">
          <p>
            {hooks
              ? `Five genuinely different cold opens, each the first ${videoSpec(project.brief).hook.span} seconds with its visuals. You pick one.`
              : "Design the whole video as beats before any narration: the question each raises, its picture and what the viewer understands. Your hook's lines open it."}
          </p>
          <p className="text-text-2">
            {usable} of {facts.length} facts available, {verified} verified. Disputed facts stay out
            of the draft.
          </p>
          {!usable && (
            <button
              className="justify-self-start text-blue"
              onClick={() => props.onOpen("research")}
            >
              Review facts
            </button>
          )}
        </div>
      )}
      {step.current &&
        (hooks ? (
          <HookList {...props} />
        ) : beats.success ? (
          <BeatSheet {...props} initial={beats.data} onDirty={setDirty} />
        ) : (
          <p role="alert">This beat sheet can’t be read. Write another draft.</p>
        ))}
      {step.state !== "approved" && !dirty && (
        <div className="grid gap-3">
          {step.current && (
            <label className="grid gap-1 type-label">
              Changes for the next draft
              <input
                className={field}
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          <Button
            variant={step.current ? "secondary" : "primary"}
            className="justify-self-start pointer-coarse:h-11"
            disabled={!usable}
            loading={action.isPending}
            onClick={() =>
              action.mutate({
                kind: step.kind,
                action: "run",
                body: { version: step.version, note },
              })
            }
          >
            {step.current ? "Write again" : hooks ? "Write hooks" : "Write beat sheet"}
          </Button>
        </div>
      )}
    </div>
  );
}
