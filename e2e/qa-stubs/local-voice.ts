import type { Page } from "@playwright/test";
import voice from "./voice.ts";

/**
 * The Local voice panel on AI providers → Voice. QA_LOCAL_VOICE picks the state: ready (the
 * default), install, installing, failed or cloud. Route: /providers?tab=voice
 */
export type LocalVoiceState = "ready" | "install" | "installing" | "failed" | "cloud";

export function localVoice(state: LocalVoiceState = "ready") {
  const installed = state === "ready";
  const job =
    state === "installing"
      ? { id: "0190eeee-0000-7000-8000-000000000001", state: "running", progress: 34, phase: "Downloading PyTorch with CUDA (about 3 GB)", error: null, createdAt: new Date(Date.now() - 4 * 60_000).toISOString() } // prettier-ignore
      : state === "failed"
        ? { id: "0190eeee-0000-7000-8000-000000000002", state: "failed", progress: 61, phase: null, error: { message: "Installing stopped: python exited with 1: ConnectionError", hint: "Check the internet connection and free disk space, then install again; finished parts are kept." }, createdAt: new Date(Date.now() - 20 * 60_000).toISOString() } // prettier-ignore
        : null;
  return {
    gpu:
      state === "cloud"
        ? null
        : { vendor: "nvidia", name: "NVIDIA GeForce RTX 3050 6GB Laptop GPU", vramMb: 6144 },
    freeDiskMb: 41_200,
    environment: { installed, source: installed ? "managed" : null, sizeGb: 7.6 },
    models: [
      { id: "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice", role: "voice", label: "Qwen3-TTS 1.7B CustomVoice", downloadGb: 4.3, licence: "Apache 2.0", url: "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice", installed }, // prettier-ignore
      { id: "openai/whisper-large-v3-turbo", role: "checks", label: "Whisper large-v3 turbo", downloadGb: 1.6, licence: "MIT", url: "https://huggingface.co/openai/whisper-large-v3-turbo", installed: installed || state === "failed" }, // prettier-ignore
    ],
    server: { url: "http://127.0.0.1:8765", running: installed, model: installed ? "Qwen3-TTS-12Hz-1.7B-CustomVoice" : null }, // prettier-ignore
    verdict: installed ? "ready" : state === "cloud" ? "cloud" : "install",
    reason: installed
      ? "Everything the local voice needs is on this computer."
      : state === "cloud"
        ? "The local voice needs an NVIDIA graphics card; on the processor it's far too slow. Use ElevenLabs or OpenAI instead."
        : "The GeForce RTX 3050 6GB Laptop GPU can run the local voice.",
    needGb: installed ? 0 : state === "failed" ? 11.9 : 13.5,
    connected: installed,
    canUninstall: installed,
    job,
  };
}

export async function stubLocalVoice(page: Page, state: LocalVoiceState = "ready") {
  await page.route("**/api/v1/workspaces/current/voice/local", (route) =>
    route.fulfill({ json: localVoice(state) }),
  );
}

export default async function stub(page: Page) {
  await voice(page);
  await stubLocalVoice(page, (process.env.QA_LOCAL_VOICE as LocalVoiceState) || "ready");
}
