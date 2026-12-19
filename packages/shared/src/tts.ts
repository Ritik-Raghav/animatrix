import { z } from "zod";
import { PROVIDER_STATUSES } from "./ai";

/** Voice providers (F05). Own recordings aren't a provider: they're an upload path (F13). */
export const TTS_PROVIDERS = ["qwenLocal", "elevenlabs", "openaiTts"] as const;
export type TtsProviderId = (typeof TTS_PROVIDERS)[number];

export const ttsRegistrySchema = z.object({
  providers: z.array(
    z.object({
      id: z.enum(TTS_PROVIDERS),
      label: z.string(),
      kind: z.enum(["local", "cloud"]),
      auth: z.enum(["apiKey", "none"]),
      setupUrl: z.string(),
      /** Which voice settings the provider honours. */
      supports: z.object({ style: z.boolean(), seed: z.boolean() }),
    }),
  ),
});
export type TtsRegistry = z.infer<typeof ttsRegistrySchema>;

export const voiceInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  /** "premade", "cloned" and so on, when the provider says. */
  category: z.string().nullable(),
});
export type VoiceInfo = z.infer<typeof voiceInfoSchema>;

export const ttsProviderViewSchema = z.object({
  id: z.uuid(),
  provider: z.enum(TTS_PROVIDERS),
  label: z.string(),
  keyHint: z.string().nullable(),
  baseUrl: z.string().nullable(),
  status: z.enum(PROVIDER_STATUSES),
  statusDetail: z.string().nullable(),
  lastTestedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type TtsProviderView = z.infer<typeof ttsProviderViewSchema>;

export const createTtsProviderBodySchema = z.object({
  provider: z.enum(TTS_PROVIDERS),
  apiKey: z.string().trim().min(8).max(400).optional(),
});

export const ttsTestResultSchema = z.object({
  status: z.enum(PROVIDER_STATUSES),
  latencyMs: z.number().int().optional(),
  voices: z.number().int(),
  error: z.string().optional(),
  hint: z.string().optional(),
  testedAt: z.iso.datetime(),
});
export type TtsTestResult = z.infer<typeof ttsTestResultSchema>;

/** Speed, a base style and a seed (F05). Providers ignore what they don't support. */
export const voiceSettingsSchema = z.object({
  speed: z.number().min(0.8).max(1.2).default(1),
  style: z.string().trim().max(300).default(""),
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .default(1234),
});
export type VoiceSettings = z.infer<typeof voiceSettingsSchema>;

export const defaultVoiceSchema = z.object({
  providerId: z.uuid(),
  provider: z.enum(TTS_PROVIDERS),
  voiceId: z.string().min(1).max(120),
  voiceName: z.string().min(1).max(120),
  settings: voiceSettingsSchema,
});
export type DefaultVoice = z.infer<typeof defaultVoiceSchema>;

export const putDefaultVoiceBodySchema = defaultVoiceSchema.omit({ provider: true });

/** One dictionary entry: a word and how the voice should say it (F05-T04). */
export const pronunciationSchema = z.object({
  word: z.string().trim().min(1).max(60),
  spoken: z.string().trim().min(1).max(120),
});
export type Pronunciation = z.infer<typeof pronunciationSchema>;

export const putPronunciationsBodySchema = z.object({
  entries: z.array(pronunciationSchema).max(500),
});

/** Measured once from a reference clip; voice QC compares takes with it (F05-T05, F13). */
export const voiceProfileSchema = z.object({
  medianPitchHz: z.number(),
  loudnessLufs: z.number(),
  spectralTiltDbPerOctave: z.number(),
  durationSec: z.number(),
  fileName: z.string(),
  measuredAt: z.iso.datetime(),
});
export type VoiceProfile = z.infer<typeof voiceProfileSchema>;

export const voiceSetupSchema = z.object({
  voice: defaultVoiceSchema.nullable(),
  pronunciations: z.array(pronunciationSchema),
  profile: voiceProfileSchema.nullable(),
});
export type VoiceSetup = z.infer<typeof voiceSetupSchema>;

export const voicePreviewBodySchema = z.object({
  text: z.string().trim().min(1).max(400).optional(),
  providerId: z.uuid(),
  voiceId: z.string().min(1).max(120),
  voiceName: z.string().min(1).max(120),
  settings: voiceSettingsSchema,
});
export type VoicePreviewBody = z.infer<typeof voicePreviewBodySchema>;

export const voicePreviewResultSchema = z.object({
  previewId: z.uuid(),
  durationSec: z.number(),
  voiceId: z.string(),
  voiceName: z.string(),
});
export type VoicePreviewResult = z.infer<typeof voicePreviewResultSchema>;

// ─── The local voice (AI providers → Voice → Local voice) ─────────────────────

/** What a local voice downloads: the voice, and Whisper for the take checks. */
export const LOCAL_VOICE_MODELS = [
  {
    id: "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
    role: "voice",
    label: "Qwen3-TTS 1.7B CustomVoice",
    downloadGb: 4.3,
    licence: "Apache 2.0",
    url: "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
  },
  {
    id: "openai/whisper-large-v3-turbo",
    role: "checks",
    label: "Whisper large-v3 turbo",
    downloadGb: 1.6,
    licence: "MIT",
    url: "https://huggingface.co/openai/whisper-large-v3-turbo",
  },
] as const;
/** PyTorch with CUDA and the voice packages, as installed. */
export const LOCAL_VOICE_ENV_GB = 7.6;
/** Graphics memory the 1.7B voice needs (it runs on a 6 GB laptop card). */
export const LOCAL_VOICE_VRAM_MB = 5_800;
/** Room to leave on the disk after installing. */
const DISK_MARGIN_MB = 2_048;

export const localVoiceVerdictSchema = z.enum(["ready", "install", "cloud", "no_space", "no_python"]); // prettier-ignore
export type LocalVoiceVerdict = z.infer<typeof localVoiceVerdictSchema>;

/**
 * Whether this computer should run the voice locally. Everything installed: ready. No NVIDIA
 * card, or too little graphics memory: a cloud voice instead (the processor is far too slow).
 * Otherwise install, if the disk has room and a Python to build the environment with.
 */
export function localVoiceVerdict(input: {
  gpu: { vendor: string; name: string; vramMb: number } | null;
  freeDiskMb: number | null;
  envInstalled: boolean;
  missingModelsGb: number;
  canBuildEnv: boolean;
}): { verdict: LocalVoiceVerdict; reason: string; needGb: number } {
  const needGb =
    Math.round((input.missingModelsGb + (input.envInstalled ? 0 : LOCAL_VOICE_ENV_GB)) * 10) / 10;
  if (input.envInstalled && input.missingModelsGb === 0)
    return { verdict: "ready", reason: "Everything the local voice needs is on this computer.", needGb }; // prettier-ignore
  if (!input.gpu || input.gpu.vendor !== "nvidia")
    return {
      verdict: "cloud",
      reason:
        "The local voice needs an NVIDIA graphics card; on the processor it's far too slow. Use ElevenLabs or OpenAI instead.",
      needGb,
    };
  if (input.gpu.vramMb < LOCAL_VOICE_VRAM_MB)
    return {
      verdict: "cloud",
      reason: `The local voice needs about 6 GB of graphics memory; the ${input.gpu.name} has ${(input.gpu.vramMb / 1024).toFixed(1)} GB. Use ElevenLabs or OpenAI instead.`,
      needGb,
    };
  if (!input.envInstalled && !input.canBuildEnv)
    return {
      verdict: "no_python",
      reason:
        "Building the voice environment needs uv (or Python 3.10 to 3.13). Install uv from docs.astral.sh/uv, then check again.",
      needGb,
    };
  if (input.freeDiskMb !== null && input.freeDiskMb < needGb * 1024 + DISK_MARGIN_MB)
    return {
      verdict: "no_space",
      reason: `Installing needs about ${Math.ceil(needGb + 2)} GB free; the disk has ${(input.freeDiskMb / 1024).toFixed(1)} GB.`,
      needGb,
    };
  return {
    verdict: "install",
    reason: `The ${input.gpu.name} can run the local voice.`,
    needGb,
  };
}

export const localVoiceViewSchema = z.object({
  gpu: z.object({ vendor: z.string(), name: z.string(), vramMb: z.number() }).nullable(),
  freeDiskMb: z.number().nullable(),
  environment: z.object({
    installed: z.boolean(),
    /** Animatrix's own install, or the creator's (PIPELINE_PYTHON). */
    source: z.enum(["managed", "own"]).nullable(),
    sizeGb: z.number(),
  }),
  models: z.array(
    z.object({
      id: z.string(),
      role: z.enum(["voice", "checks"]),
      label: z.string(),
      downloadGb: z.number(),
      licence: z.string(),
      url: z.string(),
      installed: z.boolean(),
    }),
  ),
  server: z.object({ url: z.string(), running: z.boolean(), model: z.string().nullable() }),
  verdict: localVoiceVerdictSchema,
  reason: z.string(),
  /** Still to download, in GB. */
  needGb: z.number(),
  /** Qwen3-TTS is connected as a voice provider. */
  connected: z.boolean(),
  /** Animatrix installed it, so it can remove it again. */
  canUninstall: z.boolean(),
  job: z
    .object({
      id: z.string(),
      state: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]),
      progress: z.number().int(),
      phase: z.string().nullable(),
      error: z.object({ message: z.string(), hint: z.string().optional() }).nullable(),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
});
export type LocalVoiceView = z.infer<typeof localVoiceViewSchema>;

/** Jobs on the `tts` queue. */
export const ttsJobDataSchema = z.discriminatedUnion("kind", [
  /** Build the local voice: the environment, then any missing models. */
  z.object({ kind: z.literal("voice_setup"), jobId: z.uuid(), workspaceId: z.uuid() }),
  z.object({
    kind: z.literal("voice_preview"),
    jobId: z.uuid(),
    workspaceId: z.uuid(),
    input: voicePreviewBodySchema,
    /** The preview text after the pronunciation dictionary. */
    text: z.string().min(1).max(1000),
    /** The cache key the preview is stored under. */
    settingsKey: z.string().length(64),
  }),
]);
export type TtsJobData = z.infer<typeof ttsJobDataSchema>;

/** About ten seconds read aloud: what every voice preview says. */
export const PREVIEW_TEXT =
  "Every second, the Sun turns four million tonnes of itself into light. Eight minutes later, some of that light lands on your face.";
