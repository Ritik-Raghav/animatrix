import { useNavigate } from "@tanstack/react-router";
import { ArrowUp } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Segmented } from "@/components/ui/segmented";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { scriptEstimate, SAMPLE_WORDS_PER_MINUTE } from "../format";
import { isMac } from "@/lib/use-hotkey";
import { ProviderRequiredError } from "../studio-service";
import type { ComposerMode, VideoFormat, SceneTemplate } from "../types";
import { useDraft } from "../use-studio";
import { FormatMenu, TemplateMenu } from "./composer-options";

const MODES = [
  { value: "topic", label: "Topic" },
  { value: "script", label: "Script" },
] as const;

const PLACEHOLDER: Record<ComposerMode, string> = {
  topic: "Why does the Sun keep shining?",
  script: "Paste your script here, including any paragraph breaks.",
};

const SUBMIT: Record<ComposerMode, string> = {
  topic: "Draft pitches",
  script: "Break into lines",
};

export function Composer({
  value,
  mode,
  setMode,
  format,
  setFormat,
  template,
  templates,
  setTemplate,
  onChange,
  inputRef,
}: {
  value: string;
  mode: ComposerMode;
  format: VideoFormat;
  setFormat: (value: VideoFormat) => void;
  setMode: (mode: ComposerMode) => void;
  template: SceneTemplate | null;
  templates: SceneTemplate[];
  setTemplate: (value: SceneTemplate | null) => void;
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

  const [invalid, setInvalid] = useState<ComposerMode | null>(null);
  const error =
    invalid === mode && !value.trim()
      ? mode === "topic"
        ? "Describe the topic first."
        : "Paste the script first."
      : null;
  const draft = useDraft();
  const navigate = useNavigate();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;

  const submit = () => {
    if (draft.isPending) return;
    const text = value.trim();
    if (!text) {
      setInvalid(mode);
      inputRef.current?.focus();
      return;
    }
    setInvalid(null);
    draft.mutate(
      { mode, format, text, ...(template ? { template: template.id } : {}) },
      {
        onError: (err) => {
          if (err instanceof ProviderRequiredError) {
            toast.error("Connect an AI provider to start drafting", {
              description: "Animatrix drafts with Claude, OpenAI, Gemini or a local model.",
              action: { label: "Connect one", onClick: () => void navigate({ to: "/providers" }) },
            });
          } else {
            toast.error("Drafting didn't start", { description: err.message });
          }
        },
      },
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      aria-label="Video composer"
      aria-busy={draft.isPending}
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
          if (e.target.value.trim()) setInvalid(null);
        }}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={PLACEHOLDER[mode]}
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
          disabled={draft.isPending}
          options={MODES}
          className="mr-1 w-32"
          onValueChange={(next) => {
            setInvalid(null);
            setMode(next);
          }}
        />
        <FormatMenu value={format} onChange={setFormat} disabled={draft.isPending} />
        <TemplateMenu
          templates={templates}
          value={template}
          onChange={setTemplate}
          disabled={draft.isPending}
        />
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
              loading={draft.isPending}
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
  );
}
