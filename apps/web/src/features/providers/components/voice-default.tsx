import type {
  TtsProviderView,
  TtsRegistry,
  VoiceInfo,
  VoicePreviewBody,
  VoiceSettings,
  VoiceSetup,
} from "@animatrix/shared";
import { useQuery } from "@tanstack/react-query";
import { Dices, Play, Square } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { previewUrl, requestPreview, useSaveDefaultVoice, voicesQuery } from "../voice-api";
import { field } from "./add-key-dialog";
import { Notice } from "./notice";
import { SectionHeading } from "./section-heading";

const DEFAULT_SETTINGS: VoiceSettings = { speed: 1, style: "", seed: 1234 };

/** Plays one preview at a time; starting another stops the first (F05). */
function useVoicePreview() {
  const [state, setState] = useState<{ voiceId: string; phase: "loading" | "playing" } | null>(
    null,
  );
  const audio = useRef<HTMLAudioElement | null>(null);
  const abort = useRef<AbortController | null>(null);

  function stop() {
    abort.current?.abort();
    abort.current = null;
    audio.current?.pause();
    audio.current = null;
    setState(null);
  }

  async function play(body: VoicePreviewBody) {
    stop();
    const controller = new AbortController();
    abort.current = controller;
    setState({ voiceId: body.voiceId, phase: "loading" });
    try {
      const result = await requestPreview(body, controller.signal);
      if (controller.signal.aborted) return;
      const element = new Audio(previewUrl(result.previewId));
      audio.current = element;
      element.addEventListener("ended", () => setState(null));
      await element.play();
      setState({ voiceId: body.voiceId, phase: "playing" });
    } catch (err) {
      if (controller.signal.aborted) return;
      setState(null);
      toast.error(`The ${body.voiceName} preview didn't play`, {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  useEffect(() => () => stop(), []);
  return { state, play, stop };
}

/**
 * The workspace's default voice (F05): browse a provider's voices, hear a 10-second preview
 * with the current settings, and save one with its speed, style and seed.
 */
export function DefaultVoice({
  registry,
  providers,
  setup,
}: {
  registry: TtsRegistry;
  providers: TtsProviderView[];
  setup: VoiceSetup;
}) {
  const saved = setup.voice;
  const [providerId, setProviderId] = useState(() => saved?.providerId ?? providers[0]?.id ?? "");
  const provider = providers.find((p) => p.id === providerId) ?? providers[0];
  const entry = registry.providers.find((p) => p.id === provider?.provider);
  const [choice, setChoice] = useState<{ voiceId: string; voiceName: string } | null>(
    saved ? { voiceId: saved.voiceId, voiceName: saved.voiceName } : null,
  );
  const [settings, setSettings] = useState<VoiceSettings>(saved?.settings ?? DEFAULT_SETTINGS);
  const voices = useQuery({ ...voicesQuery(provider?.id ?? ""), enabled: !!provider });
  const preview = useVoicePreview();
  const save = useSaveDefaultVoice();
  const ids = { heading: useId(), speed: useId(), style: useId(), seed: useId() };

  if (!provider || !entry)
    return (
      <section aria-labelledby={ids.heading}>
        <SectionHeading id={ids.heading}>Default voice</SectionHeading>
        <Notice>Connect a voice provider above, then choose the voice that narrates.</Notice>
      </section>
    );

  const sameProvider = saved?.providerId === provider.id;
  const changed =
    !saved ||
    !sameProvider ||
    saved.voiceId !== choice?.voiceId ||
    JSON.stringify(saved.settings) !== JSON.stringify(settings);
  const body = (v: Pick<VoiceInfo, "id" | "name">): VoicePreviewBody => ({
    providerId: provider.id,
    voiceId: v.id,
    voiceName: v.name,
    settings,
  });

  return (
    <section aria-labelledby={ids.heading}>
      <SectionHeading
        id={ids.heading}
        description="Previews read the same 10-second line with the settings below."
        aside={
          saved && (
            <span>
              Saved: <span className="text-text">{saved.voiceName}</span> on{" "}
              {registry.providers.find((p) => p.id === saved.provider)?.label}
            </span>
          )
        }
      >
        Default voice
      </SectionHeading>
      {!saved && (
        <Notice className="mb-4">
          No default voice yet. Preview a few, then save the one that should narrate.
        </Notice>
      )}
      {providers.length > 1 && (
        <Segmented
          label="Voice provider"
          value={provider.id}
          onValueChange={(id) => {
            preview.stop();
            setProviderId(id);
            setChoice(
              saved?.providerId === id
                ? { voiceId: saved.voiceId, voiceName: saved.voiceName }
                : null,
            );
          }}
          options={providers.map((p) => ({
            value: p.id,
            label: registry.providers.find((r) => r.id === p.provider)?.label ?? p.label,
          }))}
          className="mb-4 w-full sm:w-80"
        />
      )}

      {voices.isPending ? (
        <Skeleton className="h-48" aria-label={`Loading ${entry.label} voices`} />
      ) : voices.isError ? (
        <Notice
          tone="error"
          action={
            <Button size="sm" loading={voices.isFetching} onClick={() => void voices.refetch()}>
              Try again
            </Button>
          }
        >
          {entry.label} voices didn't load. {voices.error.message}
        </Notice>
      ) : voices.data.voices.length === 0 ? (
        <p className="border-y border-rule py-4 text-14 text-text-2">
          {entry.label} has no voices on this account yet.
        </p>
      ) : (
        <div className="border-y border-rule sm:max-h-[26rem] sm:overflow-y-auto">
          <table
            aria-label={`${entry.label} voices`}
            className="w-full table-fixed text-left text-13"
          >
            <thead className="sr-only">
              <tr>
                <th scope="col">Voice</th>
                <th scope="col">Preview</th>
              </tr>
            </thead>
            <tbody>
              {voices.data.voices.map((v) => {
                const selected = choice?.voiceId === v.id;
                const playing = preview.state?.voiceId === v.id;
                return (
                  <tr
                    key={v.id}
                    className={cn(
                      "border-t border-rule first:border-t-0",
                      selected ? "bg-blue-wash" : "hover:bg-panel",
                    )}
                  >
                    <th scope="row" className="p-0 text-left font-normal">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setChoice({ voiceId: v.id, voiceName: v.name })}
                        className={cn(
                          "grid min-h-14 w-full content-center gap-0.5 border-l-2 py-2.5 pl-2.5 pr-3 text-left sm:pl-3.5",
                          selected ? "border-blue" : "border-transparent",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={cn(
                              "text-14 font-medium",
                              selected ? "text-blue" : "text-text",
                            )}
                          >
                            {v.name}
                          </span>
                          {sameProvider && saved?.voiceId === v.id && (
                            <Chip tone="done">Default</Chip>
                          )}
                        </span>
                        {v.description && (
                          <span className="line-clamp-2 text-text-2">{v.description}</span>
                        )}
                      </button>
                    </th>
                    <td className="w-14 pr-1 text-right align-middle sm:w-36 sm:pr-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-text pointer-coarse:h-11"
                        icon={playing && preview.state?.phase === "playing" ? <Square /> : <Play />}
                        loading={playing && preview.state?.phase === "loading"}
                        aria-label={`${playing ? "Stop" : "Preview"} ${v.name}`}
                        onClick={() => (playing ? preview.stop() : void preview.play(body(v)))}
                      >
                        <span className="max-sm:sr-only">{playing ? "Stop" : "Preview"}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <form
        className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-[12rem_minmax(0,1fr)_11rem]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!choice) return;
          save.mutate(
            { providerId: provider.id, ...choice, settings },
            {
              onSuccess: () => toast.success(`${choice.voiceName} is the default voice`),
              onError: (err) => toast.error("The voice wasn't saved", { description: err.message }),
            },
          );
        }}
      >
        <div className="grid content-start gap-2">
          <label htmlFor={ids.speed} className="flex justify-between type-label">
            Speed
            <span className="tabular-nums text-text-2">{settings.speed.toFixed(2)}×</span>
          </label>
          <input
            id={ids.speed}
            type="range"
            min={0.8}
            max={1.2}
            step={0.05}
            value={settings.speed}
            onChange={(e) => setSettings({ ...settings, speed: Number(e.target.value) })}
            className="h-9 w-full accent-blue pointer-coarse:h-11"
          />
        </div>
        <div className="grid content-start gap-2">
          <label htmlFor={ids.style} className="type-label">
            Base style
          </label>
          <input
            id={ids.style}
            value={settings.style}
            maxLength={300}
            disabled={!entry.supports.style}
            placeholder={entry.supports.style ? "steady, full speaking voice" : ""}
            onChange={(e) => setSettings({ ...settings, style: e.target.value })}
            className={field + " h-9 text-14 disabled:opacity-45 pointer-coarse:h-11"}
          />
          {!entry.supports.style && (
            <p className="text-13 text-text-2">{entry.label} voices don't take a style.</p>
          )}
        </div>
        <div className="grid content-start gap-2">
          <label htmlFor={ids.seed} className="type-label">
            Seed
          </label>
          <div className="flex gap-1.5">
            <input
              id={ids.seed}
              type="number"
              inputMode="numeric"
              min={0}
              max={2 ** 31 - 1}
              value={settings.seed}
              disabled={!entry.supports.seed}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  seed: Math.max(0, Math.min(2 ** 31 - 1, Math.trunc(Number(e.target.value) || 0))),
                })
              }
              className={
                field + " h-9 min-w-0 text-14 tabular-nums disabled:opacity-45 pointer-coarse:h-11"
              }
            />
            <Button
              type="button"
              size="icon"
              aria-label="New seed"
              disabled={!entry.supports.seed}
              className="pointer-coarse:size-11"
              onClick={() =>
                setSettings({ ...settings, seed: Math.floor(Math.random() * 2 ** 31) })
              }
            >
              <Dices aria-hidden />
            </Button>
          </div>
          <p className="text-13 text-text-2">
            {entry.supports.seed
              ? "The same seed repeats the same read."
              : `${entry.label} can't repeat a read exactly.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-rule pt-4 sm:col-span-3">
          <span className="mr-auto text-13 text-text-2" aria-live="polite">
            {choice ? `Selected: ${choice.voiceName}` : "Select a voice in the list."}
          </span>
          <Button
            type="submit"
            variant="primary"
            loading={save.isPending}
            disabled={!choice || !changed}
            className="pointer-coarse:h-11"
          >
            Save as default voice
          </Button>
        </div>
      </form>
    </section>
  );
}
