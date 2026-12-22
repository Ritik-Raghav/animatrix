import { GENRES, type Genre, type Pitch, type SamplePitchBody, type Tone } from "@animatrix/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowUp } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { PitchOutcome } from "../../providers/components/sample-pitch";
import { usePitchJob } from "../../providers/use-pitch-job";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Segmented } from "@/components/ui/segmented";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { scriptEstimate, SAMPLE_WORDS_PER_MINUTE } from "../format";
import { isMac } from "@/lib/use-hotkey";
import { splitScript } from "../format";
import type { ComposerMode } from "../types";
import { useCreateProject } from "../../projects/project-api";
import { useHomeDraft } from "../use-home-draft";
import { useStudioChange, useStudioOverview } from "../use-studio";
import { FormatMenu, GenreMenu, ToneMenu, type FormatChoice } from "@/components/direction-menus";

const MODES = [
  { value: "topic", label: "Topic" },
  { value: "script", label: "Script" },
] as const;

const SUBMIT: Record<ComposerMode, string> = {
  topic: "Draft pitches",
  script: "Break into lines",
};

/** What kind of video the topic becomes: its shape and length, genre and tone. */
export type VideoKind = FormatChoice & { genre: Genre; tone: Tone };

export function Composer({
  value,
  mode,
  setMode,
  kind,
  setKind,
  onChange,
  inputRef,
}: {
  value: string;
  mode: ComposerMode;
  kind: VideoKind;
  setKind: (value: Partial<VideoKind>) => void;
  setMode: (mode: ComposerMode) => void;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const estimate = mode === "script" ? scriptEstimate(value) : null;
  const positions = useRef<
    Partial<Record<ComposerMode, { start: number; end: number; top: number }>>
  >({});
  // Browsers without field-sizing need a measured height as wrapping changes.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field || typeof CSS === "undefined" || CSS.supports("field-sizing", "content")) return;
    const resize = () => {
      const top = field.scrollTop;
      field.style.height = "auto";
      field.style.height = field.scrollHeight + "px";
      field.scrollTop = top;
    };
    resize();
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      resize();
    });
    if (field.parentElement) observer.observe(field.parentElement);
    return () => observer.disconnect();
  }, [inputRef, value]);

  // Keep the reading position and selection independent across drafts.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    const position = positions.current[mode];
    field.setSelectionRange(position?.start ?? 0, position?.end ?? 0);
    field.scrollTop = position?.top ?? 0;
  }, [inputRef, mode]);

  const [invalid, setInvalid] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const draft = usePitchJob("home");
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const error = invalid;

  const submit = () => {
    if (draft.running) return;
    const text = value.trim();
    if (!text || (mode === "topic" && (text.length < 3 || text.length > 500))) {
      setInvalid(
        mode === "script"
          ? "Paste the script first."
          : !text
            ? "Describe the topic first."
            : "Use 3 to 500 characters for your topic.",
      );
      inputRef.current?.focus();
      return;
    }
    setInvalid(null);
    if (mode === "script") {
      setLines(splitScript(text));
      return;
    }
    const { format, length, genre, tone } = kind;
    draft.submit({ topic: text, format, length, genre, tone, count: 3 });
  };
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        aria-label="Video composer"
        aria-busy={draft.running}
        className={cn(
          "rounded-control border bg-panel transition-[border-color,box-shadow] duration-120",
          error
            ? "border-red ring-1 ring-red"
            : "border-rule-strong focus-within:border-blue focus-within:ring-1 focus-within:ring-blue",
        )}
      >
        <label htmlFor={fieldId} className="sr-only">
          {mode === "topic" ? "Video topic" : "Video script"}
        </label>
        <textarea
          id={fieldId}
          ref={inputRef}
          value={value}
          readOnly={draft.running}
          onBlur={(e) => {
            const field = e.currentTarget;
            positions.current[mode] = {
              start: field.selectionStart,
              end: field.selectionEnd,
              top: field.scrollTop,
            };
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setInvalid(null);
            if (mode === "script") setLines([]);
          }}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={
            mode === "topic"
              ? GENRES[kind.genre].example
              : "Paste your script here, including any paragraph breaks."
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          rows={3}
          className={cn(
            "block min-h-28 w-full resize-none overflow-y-auto overscroll-contain bg-transparent px-4 pb-2 pt-4 text-16 leading-6 text-text outline-none [field-sizing:content] focus-visible:outline-none",
            mode === "script" ? "max-h-[min(45dvh,28rem)]" : "max-h-60",
          )}
        />
        {error && (
          <p id={errorId} role="alert" className="px-4 pb-2 text-13 text-red">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-2 pb-2 sm:px-3 sm:pb-3">
          <Segmented
            label="Input"
            value={mode}
            disabled={draft.running}
            options={MODES}
            className="mr-1 w-32"
            onValueChange={(next) => {
              setInvalid(null);
              setMode(next);
            }}
          />
          <FormatMenu value={kind} onChange={setKind} disabled={draft.running} />
          {mode === "topic" && (
            <>
              <GenreMenu
                value={kind.genre}
                onChange={(genre) => setKind({ genre })}
                disabled={draft.running}
              />
              <ToneMenu
                value={kind.tone}
                onChange={(tone) => setKind({ tone })}
                disabled={draft.running}
              />
            </>
          )}
          <div className="ml-auto flex items-center gap-3 max-sm:w-full">
            {estimate && (
              <span className="text-right text-13 tabular-nums text-text-2 max-sm:mr-auto max-sm:text-left">
                {estimate.words.toLocaleString("en-GB")} {estimate.words === 1 ? "word" : "words"}
                <span className="block type-meta">
                  ≈ {estimate.duration} at {SAMPLE_WORDS_PER_MINUTE} wpm
                </span>
              </span>
            )}
            <Tooltip
              content={
                <span className="flex items-center gap-1">
                  <Kbd>{isMac() ? "⌘" : "Ctrl"}</Kbd>
                  <Kbd>Enter</Kbd>
                </span>
              }
            >
              <Button
                type="submit"
                variant="primary"
                loading={draft.running}
                icon={<ArrowUp />}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                className="h-10 max-sm:flex-1 pointer-coarse:h-11"
              >
                {SUBMIT[mode]}
              </Button>
            </Tooltip>
          </div>
        </div>
      </form>
      {mode === "topic" && (draft.submitting || draft.run || draft.error) && (
        <section aria-label="Pitch drafts" className="mt-5 grid gap-3" aria-live="polite">
          {draft.error && (
            <div role="alert" className="grid gap-1 text-14">
              <p className="text-red">
                {draft.setupNeeded
                  ? "Choose a model for Pitches to start drafting"
                  : draft.error.message}
              </p>
              {draft.setupNeeded && (
                <p className="text-text-2">
                  Connect a provider and select a model for Pitches. Your topic will be here when
                  you return.
                </p>
              )}
            </div>
          )}
          {draft.run && !draft.submitting && (
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="min-w-0 text-16 font-semibold wrap-anywhere">
                {draft.run.input.topic}
              </h2>
              {!draft.running && (
                <Button size="sm" variant="ghost" onClick={draft.dismiss}>
                  Dismiss
                </Button>
              )}
            </div>
          )}
          <PitchOutcome
            draft={draft}
            action={(pitch) => draft.run && <SavePitch pitch={pitch} from={draft.run.input} />}
          />
          {(draft.error || draft.job.data?.state === "failed") && (
            <Link
              to="/providers"
              className="w-fit text-14 text-blue underline-offset-4 hover:underline"
            >
              AI providers
            </Link>
          )}
        </section>
      )}
      {mode === "script" && lines.length > 0 && (
        <section aria-label="Script lines" className="mt-5">
          <h2 className="mb-3 text-16 font-semibold">Script lines</h2>
          <ol className="max-h-80 list-decimal divide-y divide-rule overflow-auto border-y border-rule pl-8 text-14 marker:text-text-2">
            {lines.map((line, index) => (
              <li className="py-2 pl-2 wrap-anywhere" key={index}>
                {line}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

/** `from` is what the pitches were written for, whatever the composer says now. */
function SavePitch({ pitch, from }: { pitch: Pitch; from: SamplePitchBody }) {
  const overview = useStudioOverview();
  const change = useStudioChange();
  const create = useCreateProject();
  const navigate = useNavigate();
  const { draft } = useHomeDraft();
  const saved = overview.data?.queue.some(
    (t) => t.title === pitch.title.trim() && t.hook === pitch.hook.trim(),
  );
  const topicId =
    draft.topicId && overview.data?.queue.some((t) => t.id === draft.topicId)
      ? draft.topicId
      : undefined;
  const error = create.error ?? change.error;
  return (
    <div className="grid justify-items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          className="pointer-coarse:h-11"
          loading={create.isPending}
          onClick={() =>
            create.mutate(
              {
                topic: from.topic,
                format: from.format,
                length: from.length,
                genre: from.genre,
                tone: from.tone,
                pitch,
                ...(topicId ? { topicItemId: topicId } : {}),
              },
              {
                onSuccess: (project) =>
                  void navigate({ to: "/projects/$projectId", params: { projectId: project.id } }),
              },
            )
          }
        >
          Start this video
        </Button>
        {saved ? (
          <Link to="/queue" className="text-14 text-blue hover:underline">
            View in Topic queue
          </Link>
        ) : (
          <Button
            size="sm"
            className="pointer-coarse:h-11"
            loading={change.isPending}
            onClick={() =>
              change.mutate({ type: "saveTopic", title: pitch.title, hook: pitch.hook })
            }
          >
            Add to Topic queue
          </Button>
        )}
      </div>
      <p className="text-13 text-text-2">
        Start this video opens a project with this pitch chosen. Research comes next.
      </p>
      {error && (
        <p role="alert" className="text-13 text-red">
          {error.message}
        </p>
      )}
    </div>
  );
}
