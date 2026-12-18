import { OUTRO_SECONDS } from "./script-lint";

// video-studio, video 4: present/Animatic.tsx, timing.ts, preview.sh, render_final.py and mix.py.
export const studioProfile = {
  fps: 60,
  stage: [1920, 1080],
  animatic: [1280, 720],
  final: [3840, 2160],
  /** The quick-review copy rendered beside the 4K master (PLAYBOOK section 8). */
  proxy: [1920, 1080],
  push: 0.035,
  originY: 0.45,
  irisSeconds: 0.7,
  irisRadius: 75,
  cueLead: 0.05,
  /** Every cue lands within one frame of its word (PLAYBOOK section 8). */
  cueToleranceFrames: 1,
  /** timing.ts: picture before the first word, the title card after the cold open, then the end screen. */
  leadInSeconds: 0.8,
  titleCardSeconds: 1.2,
  endScreenSeconds: OUTRO_SECONDS,
  /** Each scene's length comes from its audio, plus a breathing gap (PLAYBOOK section 4). */
  breathSeconds: [0.3, 0.6],
  buildSeconds: [0.8, 1.5],
  transitionSeconds: 1,
  maxStillSeconds: 4,
  reviewBatches: 3,
  previewCrf: 18,
  animaticCrf: 20,
  render: {
    gl: ["vulkan", "swangle"],
    chunks: 8,
    concurrency: 6,
    codec: "h264",
    pixelFormat: "yuv420p",
    crf: 12,
    preset: "slow",
    colorSpace: "bt709",
    jpegQuality: 100,
  },
  audio: {
    codec: "aac",
    channels: 2,
    stemBits: 24,
    voiceLufs: -19,
    sampleRate: 48000,
    bitrate: "384k",
    lufs: -14,
    maxTruePeak: -1,
  },
} as const;
export const studioFrame = (seconds: number) => Math.round(seconds * studioProfile.fps);

// Apply the editorial lead to animation triggers only. The word and audio remain fixed.
export const studioCueFrame = (seconds: number) =>
  Math.max(0, studioFrame(seconds - studioProfile.cueLead));

/** Inclusive frame ranges for independently resumable muted renders. Mux once after joining. */
export function studioRenderPlan(seconds: number, vertical = false, outputFps: 60 | 30 = 60) {
  const frames = Math.ceil((studioFrame(seconds) * outputFps) / studioProfile.fps);
  if (!Number.isSafeInteger(frames) || frames < 1)
    throw new RangeError("A render needs at least one frame.");
  const {
    render,
    audio,
    final: [wide, short],
  } = studioProfile;
  const size = Math.ceil(frames / render.chunks);
  const chunks = Array.from({ length: Math.ceil(frames / size) }, (_, i) => {
    const start = i * size,
      end = Math.min(frames, start + size) - 1;
    return {
      start,
      end,
      flags: [
        `--frames=${start}-${end}`,
        "--muted",
        `--codec=${render.codec}`,
        `--pixel-format=${render.pixelFormat}`,
        `--crf=${render.crf}`,
        `--x264-preset=${render.preset}`,
        `--color-space=${render.colorSpace}`,
        `--jpeg-quality=${render.jpegQuality}`,
        `--concurrency=${render.concurrency}`,
      ],
    };
  });
  return {
    width: vertical ? short : wide,
    height: vertical ? wide : short,
    fps: outputFps,
    frames,
    chunks,
    gl: render.gl,
    muxFlags: [
      "-c:v",
      "copy",
      "-c:a",
      audio.codec,
      "-b:a",
      audio.bitrate,
      "-ar",
      String(audio.sampleRate),
      "-movflags",
      "+faststart",
    ],
  };
}
