import { useNavigate } from "@tanstack/react-router";
import { ArrowUp } from "lucide-react";
import { useId, useState, type RefObject } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Segmented } from "@/components/ui/segmented";
import { isMac } from "@/lib/use-hotkey";
import { ProviderRequiredError } from "../studio-service";
import type { ComposerMode, VideoFormat } from "../types";
import { useDraft } from "../use-studio";

const MODES = [
  { value: "topic", label: "Topic" },
  { value: "script", label: "Script" },
] as const;

const FORMATS = [
  { value: "explainer", label: "Explainer, 10–14 min" },
  { value: "short", label: "Short, under 60 s" },
] as const;

const PLACEHOLDER: Record<ComposerMode, string> = {
  topic: "What should viewers wonder about? For example: why does the Sun keep shining?",
  script: "Paste a script. Animatrix splits it into lines and suggests a visual for each one.",
};

const SUBMIT: Record<ComposerMode, string> = {
  topic: "Draft pitches",
  script: "Break into lines",
};

export function Composer({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [mode, setMode] = useState<ComposerMode>("topic");
  const [format, setFormat] = useState<VideoFormat>("explainer");
  const [error, setError] = useState<string | null>(null);
  const draft = useDraft();
  const navigate = useNavigate();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;

  const submit = () => {
    const text = value.trim();
    if (!text) {
      setError(mode === "topic" ? "Describe the topic first." : "Paste the script first.");
      inputRef.current?.focus();
      return;
    }
    setError(null);
    draft.mutate(
      { mode, format, text },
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
      className="rounded-control border border-rule-strong bg-panel transition-[border-color,box-shadow] duration-120 focus-within:border-blue focus-within:ring-1 focus-within:ring-blue"
    >
      <label htmlFor={fieldId} className="sr-only">
        {mode === "topic" ? "Video topic" : "Video script"}
      </label>
      <textarea
        id={fieldId}
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={PLACEHOLDER[mode]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        rows={3}
        className="block max-h-60 min-h-24 w-full resize-none bg-transparent px-4 pb-2 pt-4 text-16 text-text outline-none [field-sizing:content] focus-visible:outline-none"
      />
      {error && (
        <p id={errorId} role="alert" className="px-4 pb-2 text-13 text-red">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2.5">
        <Segmented label="Input" value={mode} onValueChange={setMode} options={MODES} />
        <Segmented label="Format" value={format} onValueChange={setFormat} options={FORMATS} />
        <span className="ml-auto hidden items-center gap-1 text-12 text-text-2 md:flex">
          <Kbd>{isMac() ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>Enter</Kbd>
        </span>
        <Button
          type="submit"
          variant="primary"
          loading={draft.isPending}
          icon={<ArrowUp />}
          className="max-md:ml-auto"
        >
          {SUBMIT[mode]}
        </Button>
      </div>
    </form>
  );
}
