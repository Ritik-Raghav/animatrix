import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, Square, Upload } from "lucide-react";
import type { ScriptLine } from "@animatrix/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useRecording } from "./use-recording";

function Preview({ clip }: { clip: Blob }) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(clip);
    if (audio.current) audio.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  return (
    <audio aria-label="Recording preview" ref={audio} controls className="h-10 w-full min-w-0" />
  );
}

export function VoiceSource({
  projectId,
  lines,
  busy,
  submit,
  children,
}: {
  projectId: string;
  lines: ScriptLine[];
  busy: boolean;
  submit: (ids: string[]) => void;
  children: ReactNode;
}) {
  const [mode, setMode] = useState("AI voice");
  const [index, setIndex] = useState(0);
  const [file, setFile] = useState<File>();
  const picker = useRef<HTMLInputElement>(null);
  const { start, stop, status, clips, error, upload } = useRecording(projectId, submit);
  const disabled = busy || upload.isPending || status !== "idle";
  const recording = status === "recording";
  const mic = mode === "Record";
  const clip = mic ? clips[index] : file;
  const ready = Object.keys(clips).length;
  return (
    <section aria-label="Narration source" className="grid min-w-0 gap-3 pt-3 text-14">
      <div role="group" aria-label="Voice source" className="flex gap-5 border-b border-rule">
        {["AI voice", "Upload", "Record"].map((name) => (
          <button
            key={name}
            disabled={disabled}
            aria-pressed={mode === name}
            onClick={() => {
              setMode(name);
              upload.reset();
            }}
            className={cn(
              "min-h-11 border-b-2 font-medium",
              mode === name
                ? "border-blue text-blue"
                : "border-transparent text-text-2 hover:text-text",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {mode === "AI voice" ? (
        children
      ) : (
        <div className="grid min-w-0 gap-4 pb-4">
          {mic ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-13 text-text-2">
                <span>
                  Line {index + 1} of {lines.length} in {lines[index]?.section}
                </span>
                <span role="status">
                  {recording ? "Recording…" : ready + " of " + lines.length + " recorded"}
                </span>
              </div>
              <p className="max-w-[48ch] text-18 leading-relaxed wrap-anywhere">
                {lines[index]?.text}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {recording ? (
                  <Button icon={<Square />} onClick={stop}>
                    Stop recording
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon={<Mic />}
                    loading={status === "starting" || status === "saving"}
                    disabled={disabled}
                    onClick={() => void start(index)}
                  >
                    {clip ? "Record again" : "Record line"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!index || disabled}
                  onClick={() => setIndex(index - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={index === lines.length - 1 || disabled}
                  onClick={() => setIndex(index + 1)}
                >
                  Next line
                </Button>
              </div>
              {lines[index + 1] && (
                <p className="text-13 text-text-2 wrap-anywhere">
                  <span className="mr-2 font-medium text-text">Up next</span>
                  {lines[index + 1]?.text}
                </p>
              )}
              {error && (
                <p role="alert" className="text-red">
                  {error}
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                Upload one reading of all {lines.length} locked lines in order. Leave a short pause
                between sentences.
              </p>
              <input
                ref={picker}
                hidden
                type="file"
                aria-label="Narration file"
                accept=".wav,.mp3,.flac"
                onChange={(e) => {
                  const next = e.currentTarget.files?.[0];
                  if (next) setFile(next);
                  upload.reset();
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  disabled={disabled}
                  icon={<Upload />}
                  onClick={() => picker.current?.click()}
                >
                  {file ? "Change file" : "Choose recording"}
                </Button>
                <span className="min-w-0 text-13 text-text-2 wrap-anywhere">
                  {file?.name ?? "WAV, FLAC or MP3 at 16 kHz or higher, up to 500 MB."}
                </span>
              </div>
            </>
          )}
          {clip && status === "idle" && <Preview clip={clip} />}
          <div className="grid justify-items-start gap-3 border-t border-rule pt-3">
            <p className="max-w-[60ch] text-13 text-text-2">
              Animatrix cleans and levels your voice, then checks each line against the script.{" "}
              {mic && "Keep this page open until you submit your takes."}
            </p>
            <Button
              variant={mic && ready !== lines.length ? "secondary" : "primary"}
              loading={busy || upload.isPending}
              disabled={disabled || (mic ? ready !== lines.length : !file)}
              onClick={() => upload.mutate(mic ? lines.map((_, i) => clips[i]!) : [file!])}
            >
              {upload.isPending ? "Uploading…" : "Process recording"}
            </Button>
            {upload.error && (
              <p role="alert" className="text-red">
                {upload.error.message}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
