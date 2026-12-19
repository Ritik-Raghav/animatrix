import {
  CLIP_PRESETS,
  CLIP_SCRIPT_MAX,
  CLIP_SECONDS,
  wordCount,
  wordsPerMinute,
  type ClipFormat,
} from "@animatrix/shared";
import { ChevronDown, Clock, RectangleHorizontal, RectangleVertical } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { lengthLabel } from "./clip-status";

const SHAPES = [
  { value: "explainer", label: "Landscape", detail: "16:9, for YouTube", Icon: RectangleHorizontal },
  { value: "short", label: "Portrait", detail: "9:16, for Shorts and Reels", Icon: RectangleVertical },
] as const; // prettier-ignore

/** Faster than this is hard to voice clearly; slower leaves the visuals room. */
const FAST_WPM = 190;

const trigger =
  "h-8 gap-1.5 px-2 text-13 text-text-2 data-[state=open]:bg-panel-2 data-[state=open]:text-text pointer-coarse:h-11";

function LengthMenu({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (s: number) => void;
  disabled?: boolean;
}) {
  const [custom, setCustom] = useState(String(value));
  const id = useId();
  const commit = () => {
    const n = Math.round(Number(custom));
    if (Number.isFinite(n)) {
      const s = Math.min(CLIP_SECONDS.max, Math.max(CLIP_SECONDS.min, n));
      onChange(s);
      setCustom(String(s));
    }
  };
  return (
    <Menu onOpenChange={(open) => open && setCustom(String(value))}>
      <MenuTrigger asChild disabled={disabled}>
        <Button
          variant="ghost"
          className={trigger}
          aria-label={`Length: ${lengthLabel(value)}`}
          icon={<Clock aria-hidden />}
        >
          <span className="tabular-nums">{lengthLabel(value)}</span>
          <ChevronDown aria-hidden className="text-text-2" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-60">
        <MenuLabel>Length</MenuLabel>
        <MenuRadioGroup value={String(value)} onValueChange={(v) => onChange(Number(v))}>
          {CLIP_PRESETS.map((s) => (
            <MenuRadioItem key={s} value={String(s)} className="tabular-nums">
              {lengthLabel(s)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        {/* Not a form: the menu is portalled, but its events still reach the composer's form. */}
        <div className="flex items-center gap-2 px-2 py-1.5">
          <label htmlFor={id} className="text-13 text-text-2">
            Exactly
          </label>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={CLIP_SECONDS.min}
            max={CLIP_SECONDS.max}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              }
              // The menu moves focus on letter and arrow keys; let the field have them.
              if (e.key !== "Escape") e.stopPropagation();
            }}
            className="h-8 w-20 rounded-control border border-rule-strong bg-panel-2 px-2 text-13 tabular-nums text-text pointer-coarse:h-11"
          />
          <span className="text-13 text-text-2">seconds</span>
        </div>
      </MenuContent>
    </Menu>
  );
}

function ShapeMenu({
  value,
  onChange,
  disabled,
}: {
  value: ClipFormat;
  onChange: (f: ClipFormat) => void;
  disabled?: boolean;
}) {
  const current = SHAPES.find((s) => s.value === value)!;
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled}>
        <Button
          variant="ghost"
          className={trigger}
          aria-label={`Shape: ${current.label}, ${current.detail}`}
          icon={<current.Icon aria-hidden />}
        >
          {current.label}
          <ChevronDown aria-hidden className="text-text-2" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-64">
        <MenuLabel>Shape</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as ClipFormat)}>
          {SHAPES.map(({ value: option, label, detail, Icon }) => (
            <MenuRadioItem key={option} value={option} className="items-start py-2">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-text-2" />
              <span className="grid gap-0.5">
                <span className="font-medium">{label}</span>
                <span className="text-12 text-text-2">{detail}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

export interface ClipDraft {
  script: string;
  seconds: number;
  format: ClipFormat;
}

/**
 * The script, its length and its shape, in the Home composer's frame. Used to start an
 * animation and, with `note`, to generate one again.
 */
export function ClipComposer({
  initial,
  submitLabel,
  busy,
  disabled,
  error,
  note,
  onSubmit,
  children,
}: {
  initial: ClipDraft;
  submitLabel: string;
  busy?: boolean;
  disabled?: boolean;
  error?: string | null;
  /** Ask what to change (generating again). */
  note?: boolean;
  onSubmit: (draft: ClipDraft & { note?: string }) => void;
  children?: ReactNode;
}) {
  const [script, setScript] = useState(initial.script);
  const [seconds, setSeconds] = useState(initial.seconds);
  const [format, setFormat] = useState<ClipFormat>(initial.format);
  const [change, setChange] = useState("");
  const [invalid, setInvalid] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { script: useId(), error: useId(), note: useId() };
  const words = wordCount(script);
  const wpm = words ? wordsPerMinute(script, seconds) : 0;
  const shown = invalid ?? error ?? null;
  const locked = busy || disabled;

  const submit = () => {
    if (locked) return;
    const text = script.trim();
    if (!text) {
      setInvalid("Write the script first.");
      field.current?.focus();
      return;
    }
    setInvalid(null);
    onSubmit({ script: text, seconds, format, ...(change.trim() ? { note: change.trim() } : {}) });
  };

  return (
    <form
      aria-label={note ? "Generate again" : "New animation"}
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
      <label htmlFor={ids.script} className="sr-only">
        Script
      </label>
      <textarea
        id={ids.script}
        ref={field}
        value={script}
        readOnly={locked}
        maxLength={CLIP_SCRIPT_MAX}
        onChange={(e) => {
          setScript(e.target.value);
          setInvalid(null);
        }}
        onKeyDown={(e) => {
          if (!e.nativeEvent.isComposing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Write the script: what the animation says, a sentence for each idea. Each sentence gets its share of the length."
        aria-invalid={shown ? true : undefined}
        aria-describedby={shown ? ids.error : undefined}
        rows={4}
        className="block max-h-[min(45dvh,28rem)] min-h-32 w-full resize-none overflow-y-auto overscroll-contain bg-transparent px-4 pb-2 pt-4 text-16 leading-6 text-text outline-none [field-sizing:content] placeholder:text-text-3 focus-visible:outline-none"
      />
      {note && (
        <div className="border-t border-rule px-4 py-3">
          <label htmlFor={ids.note} className="text-13 text-text-2">
            What should change? <span className="text-text-2">Optional</span>
          </label>
          <input
            id={ids.note}
            value={change}
            readOnly={locked}
            maxLength={2000}
            onChange={(e) => setChange(e.target.value)}
            placeholder="Slower camera on the second idea, and a warmer palette"
            className="mt-1 block h-9 w-full bg-transparent text-14 text-text outline-none placeholder:text-text-3 pointer-coarse:h-11"
          />
        </div>
      )}
      {shown && (
        <p id={ids.error} role="alert" className="px-4 pb-2 text-13 text-red">
          {shown}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-2 pb-2 sm:px-3 sm:pb-3">
        <LengthMenu value={seconds} onChange={setSeconds} disabled={locked} />
        <ShapeMenu value={format} onChange={setFormat} disabled={locked} />
        <div className="ml-auto flex items-center gap-3 max-sm:w-full">
          {words > 0 && (
            <span className="text-right text-13 tabular-nums text-text-2 max-sm:mr-auto max-sm:text-left">
              {words.toLocaleString("en-GB")} {words === 1 ? "word" : "words"}
              <span className={cn("block type-meta", wpm > FAST_WPM && "text-amber")}>
                {wpm > FAST_WPM
                  ? `${wpm} words a minute: quick for a voice-over`
                  : `${wpm} words a minute`}
              </span>
            </span>
          )}
          {children}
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
