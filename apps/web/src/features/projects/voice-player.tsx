import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { fmt } from "@animatrix/shared";

/** Lets a page play the narration from a moment (a line's start, say). */
export interface VoicePlayerControls {
  playFrom: (seconds: number) => void;
}

export function VoicePlayer({
  src,
  words,
  peaks,
  duration,
  label,
  start = 0,
  markers = [],
  muted = false,
  picture,
  onSeek,
  onTime,
  controls,
  className,
}: {
  src: string | Blob;
  words: { w: string; s: number; e: number }[];
  peaks: number[];
  duration: number;
  label: string;
  start?: number;
  markers?: number[];
  muted?: boolean;
  picture?: (time: number) => React.ReactNode;
  onSeek?: (seconds: number) => void;
  /** The playhead, as it moves. */
  onTime?: (seconds: number) => void;
  controls?: Ref<VoicePlayerControls>;
  className?: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (typeof src === "string" || !audio.current) return;
    const url = URL.createObjectURL(src);
    audio.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [src]);
  const scrub = useRef<{ pointer: number; resume: boolean } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(start);
  const [error, setError] = useState(false);
  const top = Math.max(0.001, ...peaks);
  const index = Math.max(
    0,
    words.findLastIndex((w) => w.s <= time),
  );
  const begin = Math.max(0, Math.min(index - 5, words.length - 15));
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    function tick() {
      const player = audio.current;
      if (player && !scrub.current && !player.seeking) {
        setTime(player.currentTime);
        onTime?.(player.currentTime);
      }
      frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing, onTime]);
  function seek(value: number) {
    setTime(value);
    onSeek?.(value);
    onTime?.(value);
    if (audio.current) audio.current.currentTime = value;
  }
  function play(offset = time) {
    const player = audio.current;
    if (!player) return;
    // Set the initial playback position before loading, including a selected line's offset.
    if (!player.readyState) player.currentTime = offset;
    void player.play().catch((cause: unknown) => {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError(true);
    });
  }
  useImperativeHandle(controls, () => ({
    playFrom(seconds: number) {
      seek(seconds);
      play(seconds);
    },
  }));
  function position(input: HTMLInputElement, x: number) {
    const { left, width } = input.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((x - left) / width) * duration));
  }
  return (
    <div className={cn("grid min-w-0 gap-3 border-y border-rule py-4", className)}>
      <audio
        ref={audio}
        muted={muted}
        preload="none"
        src={typeof src === "string" ? src : undefined}
        onPause={() => setPlaying(false)}
        onPlaying={() => setPlaying(true)}
        onError={() => setError(true)}
      />
      {picture?.(time)}
      <div className="flex items-center justify-between gap-2 text-13">
        <strong>{label}</strong>
        <span className="tabular-nums text-text-2">
          {fmt(time)} / {fmt(duration)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Button
          size="lg"
          className="w-11 px-0"
          variant="primary"
          icon={playing ? <Pause /> : <Play />}
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            if (playing) audio.current?.pause();
            else play();
          }}
        />
        <div className="relative h-16 min-w-0 flex-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue">
          <svg
            aria-hidden="true"
            viewBox="0 0 768 64"
            preserveAspectRatio="none"
            className="size-full"
          >
            {peaks.map((v, i) => {
              const h = Math.max(1, (30 * v) / top);
              return (
                <path
                  key={i}
                  className={i / peaks.length <= time / duration ? "stroke-blue" : "stroke-text-2"}
                  strokeWidth="2"
                  d={`M${i * 3 + 1} ${32 - h}v${2 * h}`}
                />
              );
            })}
            {markers.map((m, i) => (
              <path
                key={"cue" + i}
                className="fill-red"
                d={`M${(m / duration) * 766 + 1} 10l-5 -9h10Z`}
              />
            ))}
            <path
              className="stroke-red"
              strokeWidth="2"
              d={`M${(time / duration) * 766 + 1} 0v64`}
            />
          </svg>
          <input
            type="range"
            aria-label="Seek narration"
            aria-valuetext={fmt(time)}
            min={0}
            max={duration}
            step={0.01}
            value={time}
            className="absolute inset-0 size-full touch-pan-y cursor-pointer opacity-0"
            onPointerDown={(e) => {
              const player = audio.current;
              if (!player || !e.isPrimary || e.button !== 0 || scrub.current) return;
              // Own pointer input so the native range thumb doesn't issue intermediate seeks.
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              scrub.current = { pointer: e.pointerId, resume: !player.paused };
              player.pause();
              setTime(position(e.currentTarget, e.clientX));
            }}
            onPointerMove={(e) => {
              if (scrub.current?.pointer === e.pointerId)
                setTime(position(e.currentTarget, e.clientX));
            }}
            onPointerUp={(e) => {
              const drag = scrub.current;
              if (drag?.pointer !== e.pointerId) return;
              scrub.current = null;
              const target = position(e.currentTarget, e.clientX);
              seek(target);
              if (drag.resume && target < duration) play(target);
            }}
            onLostPointerCapture={(e) => {
              const drag = scrub.current;
              if (drag?.pointer !== e.pointerId) return;
              scrub.current = null;
              setTime(audio.current?.currentTime ?? start);
              if (drag.resume) play();
            }}
            onChange={(e) => seek(e.currentTarget.valueAsNumber)}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-red">
          Audio unavailable.{" "}
          <button
            className="underline"
            onClick={() => {
              setError(false);
              audio.current?.load();
            }}
          >
            Retry playback
          </button>
        </p>
      ) : picture ? null : (
        <p className="min-h-12 text-16 leading-relaxed wrap-anywhere">
          {words.slice(begin, begin + 15).map((w, i) => (
            <span key={begin + i} className={cn(begin + i === index && "bg-blue-wash text-blue")}>
              {w.w}{" "}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
