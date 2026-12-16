import type { VoicePreviewBody } from "@animatrix/shared";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { previewUrl, requestPreview } from "./voice-api";

/** Plays one preview at a time; starting another stops the first (F05). */
export function useVoicePreview() {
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
