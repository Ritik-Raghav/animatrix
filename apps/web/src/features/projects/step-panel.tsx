import {
  pitchesContentSchema,
  STEPS,
  type Pitch,
  type ProjectView,
  type StepKind,
  type StepView,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { TimingPanel } from "./timing-panel";
import { StylePanel } from "./style-panel";
import { AnimationPanel } from "./animation-panel";
import { PublishPanel } from "./publish-panel";
import { RenderPanel } from "./render-panel";
import { SoundPanel } from "./sound-panel";
import { VoicePanel } from "./voice-panel";
import { ScriptPanel } from "./script-panel";
import { StoryPanel } from "./story-panel";
import { ResearchPanel } from "./research-panel";
import { History } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { ApiError } from "@/lib/api";
import { field } from "../providers/components/add-key-dialog";
import { registryQuery } from "../providers/api";
import { Notice } from "../providers/components/notice";
import { useRestoreVersion, useStepAction, versionsQuery } from "./project-api";
import { STATE_LABEL, stateTone } from "./step-state";
import { PitchJourney, PitchNotes } from "./pitch-notes";

const DEF = Object.fromEntries(STEPS.map((s) => [s.kind, s])) as Record<
  StepKind,
  (typeof STEPS)[number]
>;

const minutes = (s: number) =>
  s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;

/** Time left from the pace so far, once the job is 5 % in (F23-T07). */
function Remaining({ since, progress }: { since: string; progress: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);
  if (progress < 5 || progress >= 100) return null;
  const elapsed = Math.max(0, (now - Date.parse(since)) / 1000);
  const left = (elapsed * (100 - progress)) / progress;
  return <> About {left < 90 ? minutes(left) : `${Math.round(left / 60)} min`} left.</>;
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.round((now - Date.parse(since)) / 1000));
  return (
    <span className="tabular-nums">
      {s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}
    </span>
  );
}

/** What a step is doing before its worker names the first phase. */
const STARTING: Partial<Record<StepKind, string>> = {
  pitches: "Writing pitches",
  research: "Checking sources",
  hooks: "Writing hooks",
  beats: "Writing beats",
  script: "Writing the script",
  voice: "Preparing narration",
  styleframes: "Drawing models and staging boards",
  scenes: "Preparing the animation",
  sound: "Preparing the sound",
  render: "Preparing the master",
  publish: "Preparing the publishing kit",
};
/** Steps that run long enough to be worth leaving. */
const LONG = new Set<StepKind>(["voice", "styleframes", "scenes", "sound", "render"]);

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Version n, who wrote it and when, with the earlier ones a click away (F07). */
function VersionLine({ project, step }: { project: ProjectView; step: StepView }) {
  const [open, setOpen] = useState(false);
  const versions = useQuery({ ...versionsQuery(project.id, step.kind), enabled: open });
  const restore = useRestoreVersion(project.id);
  const registry = useQuery(registryQuery);
  // "Claude Sonnet 5.5" rather than the model's id, when the registry knows it.
  const name = (id: string | null) =>
    registry.data?.providers.flatMap((p) => p.models).find((m) => m.id === id)?.label ??
    id ??
    "a model";
  const v = step.current;
  if (!v) return null;
  const locked = step.state === "locked" || step.state === "queued" || step.state === "running";
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-13 text-text-2">
      <p>
        Version {v.n}
        {step.versionCount > 1 && ` of ${step.versionCount}`},{" "}
        {step.kind === "render"
          ? "rendered locally"
          : v.createdBy === "ai"
            ? step.kind === "styleframes"
              ? `drawn by ${name(v.modelUsed)}`
              : step.kind === "voice"
                ? `narrated by ${name(v.modelUsed)}`
                : `written by ${name(v.modelUsed)}`
            : "edited by you"}{" "}
        on {day(v.createdAt)}.{v.note && ` Note: “${v.note}”`}
      </p>
      {step.versionCount > 1 && (
        <Menu open={open} onOpenChange={setOpen}>
          <MenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              icon={<History />}
              className="-mr-2 pointer-coarse:h-11"
            >
              Versions
            </Button>
          </MenuTrigger>
          <MenuContent align="end" className="w-72">
            <MenuLabel>Restore an earlier version</MenuLabel>
            {versions.isPending ? (
              <MenuItem disabled>Loading…</MenuItem>
            ) : versions.isError ? (
              <MenuItem disabled>Versions didn't load</MenuItem>
            ) : (
              versions.data.versions.map((x) => (
                <MenuItem
                  key={x.id}
                  disabled={x.n === v.n || locked}
                  onSelect={() =>
                    restore.mutate(
                      { kind: step.kind, n: x.n, version: step.version },
                      {
                        onSuccess: () =>
                          toast(`Version ${x.n} restored as version ${step.versionCount + 1}`),
                        onError: (err) =>
                          toast.error("It wasn't restored", { description: err.message }),
                      },
                    )
                  }
                >
                  <span className="grid gap-0.5">
                    <span>
                      Version {x.n}
                      {x.n === v.n && " (current)"}
                    </span>
                    <span className="text-12 text-text-2">
                      {x.createdBy === "ai" ? name(x.modelUsed) : "You"}, {day(x.createdAt)}
                      {x.note && <span className="block">{x.note}</span>}
                    </span>
                  </span>
                </MenuItem>
              ))
            )}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}

function PitchDetail({ pitch }: { pitch: Pitch }) {
  return (
    <div className="grid gap-4 pb-1 pt-3 text-14">
      <div className="grid gap-4 sm:grid-cols-2">
        <PitchJourney pitch={pitch} />
        <div>
          <h4 className="type-label text-text-2">Surprises</h4>
          <ul className="mt-1.5 grid list-disc gap-1 pl-5 marker:text-text-2">
            {pitch.surprises.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </div>
      <PitchNotes pitch={pitch} />
    </div>
  );
}

/**
 * The pitches as one choice (F08): each row shows the title and hook; the selected one opens
 * to show its journey, surprises and reveal.
 */
function PitchChoice({
  pitches,
  selected,
  onSelect,
  chosen,
  readOnly,
}: {
  pitches: Pitch[];
  selected: number | null;
  onSelect: (i: number) => void;
  chosen: number | null;
  readOnly: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="border-y border-rule">
      <legend className="sr-only">Pitches</legend>
      <ol className="divide-y divide-rule">
        {pitches.map((p, i) => {
          const on = selected === i;
          return (
            <li key={`${i}-${p.title}`} className={cn(on && "bg-blue-wash")}>
              <label
                className={cn(
                  "grid cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 border-l-2 px-3 py-3.5 sm:px-4",
                  on ? "border-blue" : "border-transparent hover:bg-panel-2",
                  readOnly && "cursor-default",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  checked={on}
                  disabled={readOnly && !on}
                  onChange={() => onSelect(i)}
                  className="mt-1 size-4 accent-blue"
                />
                <span className="min-w-0 wrap-anywhere">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-16 font-semibold", on && "text-blue")}>
                      {p.title}
                    </span>
                    {chosen === i && <Chip tone="done">Chosen</Chip>}
                  </span>
                  <span className="mt-1 block max-w-[68ch] text-14 text-text">{p.hook}</span>
                </span>
              </label>
              {on && (
                <div className="pb-3 pl-[3.25rem] pr-3 sm:pr-4">
                  <PitchDetail pitch={p} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

function RunControls({
  label,
  busy,
  onRun,
  primary = true,
}: {
  label: string;
  busy: boolean;
  onRun: (count: number) => void;
  primary?: boolean;
}) {
  const [count, setCount] = useState(5);
  const id = useId();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label htmlFor={id} className="grid gap-1.5 type-label">
        How many
        <select
          id={id}
          value={count}
          onChange={(e) => setCount(Number(e.target.value))}
          className="h-9 rounded-control border border-rule-strong bg-panel px-3 text-14 text-text pointer-coarse:h-11"
        >
          {[3, 4, 5, 6, 8, 10].map((n) => (
            <option key={n} value={n}>
              {n} pitches
            </option>
          ))}
        </select>
      </label>
      <Button
        variant={primary ? "primary" : "secondary"}
        loading={busy}
        className="pointer-coarse:h-11"
        onClick={() => onRun(count)}
      >
        {label}
      </Button>
    </div>
  );
}

function ActionError({ error }: { error: Error | null }) {
  if (!error) return null;
  const setup =
    error instanceof ApiError && /Choose a model|Connect (Claude Code|Codex)/.test(error.message);
  return (
    <p role="alert" className="text-14 text-red">
      {error.message}{" "}
      {setup && (
        <Link
          to="/providers"
          search={{ tab: error.message.startsWith("Connect ") ? "connections" : "steps" }}
          className="text-blue underline-offset-4 hover:underline"
        >
          Open AI providers
        </Link>
      )}
    </p>
  );
}

/** The open step: its state, its draft and what the creator can do next. */
export function StepPanel({
  project,
  step,
  onOpen,
}: {
  project: ProjectView;
  step: StepView;
  onOpen: (kind: StepKind) => void;
}) {
  const def = DEF[step.kind];
  const action = useStepAction(project.id);
  const pitches = pitchesContentSchema.safeParse(step.current?.content);
  const options = pitches.success ? pitches.data.pitches : [];
  const [selected, setSelected] = useState<number | null>(
    step.current?.choice ?? (options.length ? 0 : null),
  );
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const noteId = useId();
  const index = STEPS.findIndex((s) => s.kind === step.kind);
  const previous = STEPS[index - 1];
  const following = STEPS[index + 1];
  const busy = step.state === "queued" || step.state === "running";

  const run = (body: { count?: number; note?: string }, name: "run" | "request-changes" = "run") =>
    action.mutate(
      { kind: step.kind, action: name, body: { version: step.version, ...body } },
      {
        onSuccess: () => {
          setAsking(false);
          setNote("");
        },
      },
    );

  return (
    <section aria-labelledby="step-h" className="min-w-0">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="type-meta tabular-nums text-text-2">Step {def.number}</p>
          <h2 id="step-h" className="type-heading">
            {def.label}
          </h2>
          <p className="mt-1 text-14 text-text-2">{def.summary}</p>
        </div>
        <Chip tone={stateTone(step)}>
          {step.runnable || step.state !== "blocked" ? STATE_LABEL[step.state] : "Later"}
        </Chip>
      </div>

      <div className="grid gap-5">
        {!step.runnable ? (
          <p className="border-y border-rule py-5 text-14 text-text-2">
            {def.label} arrives in a later update.{" "}
            {step.kind === "styleframes" &&
              project.steps.some((s) => s.kind === "voice" && s.state === "locked") && (
                <button className="text-blue hover:underline" onClick={() => onOpen("timeline")}>
                  Review word timing
                </button>
              )}
          </p>
        ) : step.state === "blocked" ? (
          <p className="border-y border-rule py-5 text-14 text-text-2">
            Starts once {previous?.label.toLowerCase()} is approved.{" "}
            {previous && (
              <button
                type="button"
                className="text-blue underline-offset-4 hover:underline"
                onClick={() => onOpen(previous.kind)}
              >
                Open {previous.label}
              </button>
            )}
          </p>
        ) : (
          <>
            {step.state === "stale" && step.kind !== "timeline" && step.kind !== "styleframes" && (
              <Notice>
                {step.staleReason ?? "Something this was based on changed."}{" "}
                {step.kind === "render"
                  ? "Render again to use the new inputs."
                  : "Write it again, or keep it as it is."}
              </Notice>
            )}
            {step.state === "failed" && (
              <Notice tone="error">
                {step.job?.error?.message ?? "The last run didn't finish."}
                {step.job?.error?.hint && (
                  <span className="block text-13 text-text-2">{step.job.error.hint}</span>
                )}
              </Notice>
            )}

            {step.kind === "research" && (
              <div hidden={busy} className="min-w-0">
                <ResearchPanel onOpen={onOpen} project={project} step={step} action={action} />
              </div>
            )}
            {busy ? (
              <div className="grid gap-3 border-y border-rule py-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-14" aria-live="polite">
                    <span className="text-blue">
                      {step.state === "queued"
                        ? "Waiting for a worker"
                        : (step.job?.phase ?? STARTING[step.kind] ?? "Starting")}
                    </span>
                    {step.job && (
                      <span className="text-text-2">
                        , <Elapsed since={step.job.createdAt} />
                      </span>
                    )}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="pointer-coarse:h-11"
                    loading={action.isPending}
                    onClick={() =>
                      action.mutate({
                        kind: step.kind,
                        action: "cancel",
                        body: { version: step.version },
                      })
                    }
                  >
                    Cancel
                  </Button>
                </div>
                {step.state === "running" && (
                  <div className="grid gap-1.5">
                    <div
                      role="progressbar"
                      aria-label={`${def.label} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={step.job?.progress ?? 0}
                      aria-valuetext={`${step.job?.progress ?? 0}%: ${step.job?.phase ?? "starting"}`}
                      className="h-1 overflow-hidden rounded-mark bg-rule"
                    >
                      <div
                        className="h-full origin-left bg-blue motion-safe:transition-transform duration-(--dur-base) ease-out"
                        style={{ transform: `scaleX(${(step.job?.progress ?? 0) / 100})` }}
                      />
                    </div>
                    <p className="text-13 tabular-nums text-text-2">
                      {step.job?.progress ?? 0}% done.
                      {step.job && (
                        <Remaining since={step.job.createdAt} progress={step.job.progress} />
                      )}
                      {LONG.has(step.kind) && " You can leave this page; it keeps going."}
                    </p>
                  </div>
                )}
              </div>
            ) : step.kind === "publish" ? (
              <PublishPanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "render" ? (
              <RenderPanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "sound" ? (
              <SoundPanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "scenes" ? (
              <AnimationPanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "styleframes" ? (
              <StylePanel {...{ step, project, onOpen, action }} />
            ) : step.kind === "timeline" ? (
              <TimingPanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "voice" ? (
              <VoicePanel key={step.version} {...{ step, project, onOpen, action }} />
            ) : step.kind === "script" ? (
              <ScriptPanel
                key={step.version}
                project={project}
                step={step}
                action={action}
                onOpen={onOpen}
              />
            ) : step.kind === "hooks" || step.kind === "beats" ? (
              <StoryPanel
                key={step.version}
                project={project}
                step={step}
                action={action}
                onOpen={onOpen}
              />
            ) : step.kind === "research" ? null : options.length === 0 ? (
              <div className="grid gap-4 border-y border-rule py-5">
                <p className="max-w-[68ch] text-14">
                  The model for Pitches writes ideas for{" "}
                  <span className="font-medium">{project.brief.topic}</span>, each with a hook, a
                  journey and a reveal. You pick one.
                </p>
                <RunControls
                  label="Write pitches"
                  busy={action.isPending}
                  onRun={(count) => run({ count })}
                />
              </div>
            ) : (
              <PitchChoice
                pitches={options}
                selected={selected}
                onSelect={setSelected}
                chosen={step.state === "approved" ? (step.current?.choice ?? null) : null}
                readOnly={step.state === "approved"}
              />
            )}

            {step.current && <VersionLine project={project} step={step} />}

            {!busy && options.length > 0 && (
              <div className="grid gap-3">
                {step.state === "approved" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {following && (
                      <Button
                        variant="primary"
                        className="pointer-coarse:h-11"
                        onClick={() => onOpen(following.kind)}
                      >
                        Go to {following.label}
                      </Button>
                    )}
                    <Button
                      className="pointer-coarse:h-11"
                      loading={action.isPending}
                      onClick={() =>
                        action.mutate({
                          kind: step.kind,
                          action: "reopen",
                          body: { version: step.version },
                        })
                      }
                    >
                      Change the pick
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {step.state === "awaiting_review" && (
                      <Button
                        variant="primary"
                        className="pointer-coarse:h-11"
                        disabled={selected === null}
                        loading={action.isPending && action.variables?.action === "approve"}
                        onClick={() =>
                          action.mutate(
                            {
                              kind: step.kind,
                              action: "approve",
                              body: { version: step.version, choice: selected ?? 0 },
                            },
                            { onSuccess: (p) => toast.success(`${p.title} is the pitch`) },
                          )
                        }
                      >
                        Use this pitch
                      </Button>
                    )}
                    {step.state === "awaiting_review" && (
                      <Button
                        className="pointer-coarse:h-11"
                        aria-expanded={asking}
                        onClick={() => setAsking(!asking)}
                      >
                        Request changes
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      className="text-text pointer-coarse:h-11"
                      loading={action.isPending && action.variables?.action === "run"}
                      onClick={() => run({ count: options.length })}
                    >
                      Write again
                    </Button>
                  </div>
                )}
                {asking && (
                  <form
                    className="grid gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (note.trim())
                        run({ note: note.trim(), count: options.length }, "request-changes");
                    }}
                  >
                    <label htmlFor={noteId} className="type-label">
                      What should change?
                    </label>
                    <textarea
                      id={noteId}
                      value={note}
                      maxLength={1000}
                      rows={3}
                      placeholder="More about how we measured it; less history."
                      onChange={(e) => setNote(e.target.value)}
                      className={field + " text-14"}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={!note.trim()}
                        loading={action.isPending}
                        className="pointer-coarse:h-11"
                      >
                        Send and write again
                      </Button>
                      <Button
                        variant="ghost"
                        className="pointer-coarse:h-11"
                        onClick={() => setAsking(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
            <ActionError error={action.error} />
          </>
        )}
      </div>
    </section>
  );
}
