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

/** Jobs on the `tts` queue. */
export const ttsJobDataSchema = z.discriminatedUnion("kind", [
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
