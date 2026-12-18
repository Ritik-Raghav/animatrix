import { SPEECH_TAKES, SPEECH_TEXT_MAX, wordCount, type SpeechPace } from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Gauge, Layers, Mic } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { voiceSetupQuery } from "../providers/voice-api";
import { clock, PACE_LABEL, PACE_WPS } from "./speech-status";

const trigger =
  "h-8 gap-1.5 px-2 text-13 text-text-2 data-[state=open]:bg-panel-2 data-[state=open]:text-text pointer-coarse:h-11";

const PACE_DETAIL: Record<SpeechPace, string> = {
  explainer: "About 156 words a minute, unhurried",
  short: "About 180 words a minute, brisker",
};

export interface SpeechDraft {
  text: string;
  pace: SpeechPace;
  takes: number;
}

/** The saved default voice, shown as a link to where it's chosen. */
function VoiceLink() {
  const setup = useQuery(voiceSetupQuery);
  const name = setup.data?.voice?.voiceName;
  return (
    <Button asChild variant="ghost" className={trigger}>
      <Link
        to="/providers"
        search={{ tab: "voice" }}
        aria-label={name ? `Voice: ${name}. Change it in AI providers` : "Choose a voice"}
      >
        <Mic aria-hidden />
        {setup.isPending ? "Voice" : (name ?? "Choose a voice")}
      </Link>
    </Button>
  );
}

/** Text, pace and takes, in the Home composer's frame. Starts a speech or voices it again. */
export function SpeechComposer({
  initial,
  submitLabel,
  label,
  busy,
  disabled,
  error,
  onSubmit,
}: {
  initial: SpeechDraft;
  submitLabel: string;
  label: string;
  busy?: boolean;
  disabled?: boolean;
  error?: string | null;
  onSubmit: (draft: SpeechDraft) => void;
}) {
  const [text, setText] = useState(initial.text);
  const [pace, setPace] = useState<SpeechPace>(initial.pace);
  const [takes, setTakes] = useState(initial.takes);
  const [invalid, setInvalid] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { text: useId(), error: useId() };
  const words = wordCount(text);
  const shown = invalid ?? error ?? null;
  const locked = busy || disabled;

  const submit = () => {
    if (locked) return;
    if (!text.trim()) {
      setInvalid("Write the text first.");
      field.current?.focus();
      return;
    }
    setInvalid(null);
    onSubmit({ text: text.trim(), pace, takes });
  };

  return (
    <form
      aria-label={label}
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        "rounded-control border bg-panel transition-[border-color,box-shadow] duration-120",
        shown
          ? "border-red ring-1 ring-red"
          : "border-rule-strong focus-within:border-blue focus-within:ring-1 focus-within:ring-blue",
      )}
    >
      <label htmlFor={ids.text} className="sr-only">
        Text to voice
      </label>
      <textarea
        id={ids.text}
        ref={field}
        value={text}
        readOnly={locked}
        maxLength={SPEECH_TEXT_MAX}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(null);
        }}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Paste or write what the voice should read. Each sentence becomes a line you can redo on its own."
        aria-invalid={shown ? true : undefined}
        aria-describedby={shown ? ids.error : undefined}
        rows={4}
        className="block max-h-[min(50dvh,32rem)] min-h-32 w-full resize-none overflow-y-auto overscroll-contain bg-transparent px-4 pb-2 pt-4 text-16 leading-6 text-text outline-none [field-sizing:content] placeholder:text-text-3 focus-visible:outline-none"
      />
      {shown && (
        <p id={ids.error} role="alert" className="px-4 pb-2 text-13 text-red">
          {shown}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-2 pb-2 sm:px-3 sm:pb-3">
        <VoiceLink />
        <Menu>
          <MenuTrigger asChild disabled={locked}>
            <Button
              variant="ghost"
              className={trigger}
              aria-label={`Pace: ${PACE_LABEL[pace]}`}
              icon={<Gauge aria-hidden />}
            >
              {PACE_LABEL[pace]}
              <ChevronDown aria-hidden className="text-text-2" />
            </Button>
          </MenuTrigger>
          <MenuContent className="w-72">
            <MenuLabel>Pace</MenuLabel>
            <MenuRadioGroup value={pace} onValueChange={(v) => setPace(v as SpeechPace)}>
              {(["explainer", "short"] as const).map((p) => (
                <MenuRadioItem key={p} value={p} className="items-start py-2">
                  <span className="grid gap-0.5">
                    <span className="font-medium">{PACE_LABEL[p]}</span>
                    <span className="text-12 text-text-2">{PACE_DETAIL[p]}</span>
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild disabled={locked}>
            <Button
              variant="ghost"
              className={trigger}
              aria-label={`Takes: ${takes} per paragraph`}
              icon={<Layers aria-hidden />}
            >
              {takes} {takes === 1 ? "take" : "takes"}
              <ChevronDown aria-hidden className="text-text-2" />
            </Button>
          </MenuTrigger>
          <MenuContent className="w-72">
            <MenuLabel>Takes per paragraph</MenuLabel>
            <MenuRadioGroup value={String(takes)} onValueChange={(v) => setTakes(Number(v))}>
              {SPEECH_TAKES.map((n) => (
                <MenuRadioItem key={n} value={String(n)}>
                  {n} {n === 1 ? "take" : "takes"}
                  {n === 3 && <span className="ml-auto text-12 text-text-2">Recommended</span>}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            <p className="px-2 pb-2 pt-1 text-12 text-text-2">
              Each take is checked for accuracy, pace and drawl, and the best one is kept. More
              takes, better odds, longer wait.
            </p>
          </MenuContent>
        </Menu>
        <div className="ml-auto flex items-center gap-3 max-sm:w-full">
          {words > 0 && (
            <span className="text-right text-13 tabular-nums text-text-2 max-sm:mr-auto max-sm:text-left">
              {words.toLocaleString("en-GB")} {words === 1 ? "word" : "words"}
              <span className="block type-meta">≈ {clock(words / PACE_WPS[pace])} spoken</span>
            </span>
          )}
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={disabled}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            className="h-10 max-sm:flex-1 pointer-coarse:h-11"
          >
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
