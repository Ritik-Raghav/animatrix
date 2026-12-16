import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { recordingLimit, recordingUploadSchema } from "@animatrix/shared";
import { apiUpload } from "@/lib/api";

// Decode each browser's native recording into a portable mono PCM file.
async function wav(data: Blob) {
  const context = new AudioContext({ sampleRate: 48000 });
  try {
    const audio = await context.decodeAudioData(await data.arrayBuffer());
    const samples = audio.getChannelData(0);
    if (samples.length < 4800) throw new Error("Record a longer line.");
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const label = (offset: number, text: string) =>
      new Uint8Array(buffer, offset, text.length).set(new TextEncoder().encode(text));
    label(0, "RIFF");
    view.setUint32(4, buffer.byteLength - 8, true);
    label(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, audio.sampleRate, true);
    view.setUint32(28, audio.sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    label(36, "data");
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) =>
      view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(v * 32768))), true),
    );
    return new Blob([buffer], { type: "audio/wav" });
  } finally {
    await context.close();
  }
}

export function useRecording(projectId: string, submit: (ids: string[]) => void) {
  const [clips, setClips] = useState<Record<number, Blob>>({});
  const [status, setStatus] = useState<"idle" | "starting" | "recording" | "saving">("idle");
  const [error, setError] = useState("");
  const active = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recorder = active.current;
      active.current = null;
      recorder?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);
  async function start(index: number) {
    setError("");
    setStatus("starting");
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      active.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (active.current !== recorder) return;
        active.current = null;
        setStatus("saving");
        void wav(new Blob(chunks, { type: recorder.mimeType }))
          .then((clip) => setClips((old) => ({ ...old, [index]: clip })))
          .catch(() => setError("Couldn’t read this take. Record the whole line again."))
          .finally(() => setStatus("idle"));
      };
      recorder.onerror = () => {
        active.current = null;
        recorder.stream.getTracks().forEach((t) => t.stop());
        setStatus("idle");
        setError("Recording stopped unexpectedly. Please try again.");
      };
      recorder.start();
      setStatus("recording");
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setError(
        "Microphone unavailable. Allow microphone access on localhost or HTTPS, or upload a recording.",
      );
      setStatus("idle");
    }
  }
  const upload = useMutation({
    mutationFn: async (files: Blob[]) => {
      if (files.some((file) => !file.size || file.size > recordingLimit))
        throw new Error("Choose a non-empty recording up to 500 MB.");
      const ids: string[] = [];
      for (const file of files) {
        const result = await apiUpload(
          "/api/v1/workspaces/current/projects/" + projectId + "/voice/recordings",
          file,
          recordingUploadSchema,
        );
        ids.push(result.recordingId);
      }
      return ids;
    },
    onSuccess: (ids) => {
      if (mounted.current) submit(ids);
    },
  });
  return { clips, status, error, start, stop: () => active.current?.stop(), upload };
}
