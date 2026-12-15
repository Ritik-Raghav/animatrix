import type { Pronunciation, VoiceProfile, VoiceSetup } from "@animatrix/shared";
import { Plus, Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useMeasureProfile, useRemoveProfile, useSavePronunciations } from "../voice-api";
import { field } from "./add-key-dialog";
import { SectionHeading } from "./section-heading";

/** Word → spoken form, applied before every synthesis (F05-T04). */
export function Pronunciations({ entries }: { entries: Pronunciation[] }) {
  const save = useSavePronunciations();
  const [word, setWord] = useState("");
  const [spoken, setSpoken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ids = { heading: useId(), word: useId(), spoken: useId(), error: useId() };
  const wordInput = useRef<HTMLInputElement>(null);

  function add() {
    const w = word.trim();
    const s = spoken.trim();
    if (!w || !s) {
      setError("Fill in the word and how to say it.");
      return;
    }
    if (entries.some((e) => e.word.toLowerCase() === w.toLowerCase())) {
      setError(`"${w}" is already in the list.`);
      return;
    }
    setError(null);
    save.mutate([...entries, { word: w, spoken: s }], {
      onSuccess: () => {
        setWord("");
        setSpoken("");
        wordInput.current?.focus();
      },
      onError: (err) => setError(err.message),
    });
  }

  return (
    <section aria-labelledby={ids.heading}>
      <SectionHeading
        id={ids.heading}
        description={
          <>
            Applied before any voice reads a script. Whole words only, so &ldquo;pole&rdquo; never
            changes &ldquo;polar&rdquo;.
          </>
        }
      >
        Pronunciation
      </SectionHeading>
      <table
        aria-label="Pronunciation dictionary"
        className="w-full table-fixed border-y border-rule text-left text-13"
      >
        <thead className="text-text-2">
          <tr className="[&>th]:py-2.5 [&>th]:font-medium">
            <th scope="col" className="w-[40%] pl-2 sm:pl-3">
              Word
            </th>
            <th scope="col">Said as</th>
            <th scope="col" className="w-14">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.length === 0 && (
            <tr className="border-t border-rule">
              <td colSpan={3} className="py-3.5 pl-2 text-text-2 sm:pl-3">
                No words yet. Add names and terms the voices get wrong.
              </td>
            </tr>
          )}
          {entries.map((e) => (
            <tr key={e.word} className="border-t border-rule">
              <th
                scope="row"
                className="py-2.5 pl-2 pr-3 text-left text-14 font-medium wrap-anywhere sm:pl-3"
              >
                {e.word}
              </th>
              <td className="py-2.5 pr-3 text-14 text-text wrap-anywhere">{e.spoken}</td>
              <td className="pr-1 text-right sm:pr-2">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${e.word}`}
                  className="pointer-coarse:size-11"
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate(
                      entries.filter((x) => x !== e),
                      {
                        onError: (err) =>
                          toast.error("It wasn't removed", { description: err.message }),
                      },
                    )
                  }
                >
                  <X aria-hidden />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor={ids.word} className="sr-only">
          Word
        </label>
        <input
          ref={wordInput}
          id={ids.word}
          value={word}
          maxLength={60}
          placeholder="Word, for example Olbers"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          onChange={(e) => setWord(e.target.value)}
          className={field + " h-9 text-14 pointer-coarse:h-11"}
        />
        <label htmlFor={ids.spoken} className="sr-only">
          Said as
        </label>
        <input
          id={ids.spoken}
          value={spoken}
          maxLength={120}
          placeholder="Said as, for example OL-bers"
          onChange={(e) => setSpoken(e.target.value)}
          className={field + " h-9 text-14 pointer-coarse:h-11"}
        />
        <Button
          type="submit"
          icon={<Plus />}
          loading={save.isPending}
          className="pointer-coarse:h-11"
        >
          Add word
        </Button>
        {error && (
          <p id={ids.error} role="alert" className="text-13 text-red sm:col-span-3">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

function formatTilt(db: number) {
  return `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)} dB per octave`;
}

const facts = (p: VoiceProfile) => [
  { label: "Median pitch", value: `${Math.round(p.medianPitchHz)} Hz` },
  {
    label: "Loudness",
    value: `${p.loudnessLufs < 0 ? "−" : ""}${Math.abs(p.loudnessLufs).toFixed(1)} LUFS`,
  },
  { label: "Spectral tilt", value: formatTilt(p.spectralTiltDbPerOctave) },
  { label: "Measured from", value: `${p.fileName}, ${Math.round(p.durationSec)} s` },
];

/** The reference that voice QC compares every take with (F05-T05, F13). */
export function VoiceProfileSection({ profile }: { profile: VoiceSetup["profile"] }) {
  const measure = useMeasureProfile();
  const remove = useRemoveProfile();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const ids = { heading: useId(), file: useId(), error: useId() };

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    measure.mutate(file, {
      onSuccess: () => toast.success("Voice profile measured", { description: file.name }),
      onError: (err) => setError(err.message),
    });
  }

  return (
    <section aria-labelledby={ids.heading}>
      <SectionHeading
        id={ids.heading}
        description="Measured once from a clip of the narration voice, at least 5 seconds of normal speech. Voice QC checks every take against it."
        aside={
          <>
            <input
              ref={input}
              id={ids.file}
              type="file"
              accept="audio/*,.wav,.flac,.mp3,.m4a,.ogg"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              icon={<Upload />}
              loading={measure.isPending}
              className="pointer-coarse:h-11"
              onClick={() => input.current?.click()}
            >
              {profile ? "Measure another clip" : "Choose a clip"}
            </Button>
          </>
        }
      >
        Voice profile
      </SectionHeading>
      {profile ? (
        <dl className="grid grid-cols-2 border-y border-rule sm:grid-cols-4">
          {facts(profile).map((f, i) => (
            <div
              key={f.label}
              className={cn(
                "grid content-start gap-1 border-rule py-3.5 pr-3",
                i % 2 === 1 && "max-sm:border-l max-sm:pl-3",
                i >= 2 && "max-sm:border-t",
                i > 0 && "sm:border-l sm:pl-4",
              )}
            >
              <dt className="type-meta text-text-2">{f.label}</dt>
              <dd className="text-14 font-medium tabular-nums text-text wrap-anywhere">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="border-y border-rule py-4 text-14 text-text-2">
          {measure.isPending ? "Measuring the clip…" : "No profile yet."}
        </p>
      )}
      {error && (
        <p id={ids.error} role="alert" className="mt-3 text-13 text-red">
          {error}
        </p>
      )}
      {profile && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 -ml-3 pointer-coarse:h-11"
          loading={remove.isPending}
          onClick={() =>
            remove.mutate(undefined, { onSuccess: () => toast("Voice profile removed") })
          }
        >
          Remove profile
        </Button>
      )}
    </section>
  );
}
