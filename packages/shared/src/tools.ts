import { checkSchema } from "./render";
import { z } from "zod";

/*
 * The Python tools contract (ARCHITECTURE.md section 8.2): one input and one output schema per
 * tool, defined here once. `bun run --cwd packages/shared tool-schemas` writes them as JSON
 * Schema to services/pipeline-py/schemas, where the Python tests check against the same files.
 */

export const toolProgressSchema = z.object({
  type: z.literal("progress"),
  pct: z.number().int().min(0).max(100),
  stage: z.string(),
  msg: z.string().optional(),
});
export type ToolProgress = z.infer<typeof toolProgressSchema>;

/** A voice's normal register, in the units voice QC measures (lesson 26). */
export const voiceRefSchema = z.object({
  f0Hz: z.number().positive(),
  levelDb: z.number(),
  tiltDb: z.number(),
});

export const alignedWordSchema = z.object({ w: z.string(), s: z.number(), e: z.number() });
const effortSchema = z.object({
  f0Hz: z.number(),
  tailF0Hz: z.number(),
  levelDb: z.number(),
  tiltDb: z.number(),
  issues: z.array(z.string()),
});

const drawlSchema = z.object({
  maxStretchMid: z.number(),
  maxStretchEnd: z.number(),
  issues: z.array(z.string()),
});

export const voiceQcInputSchema = z.object({
  takes: z
    .array(
      z.object({
        id: z.string(),
        /** An absolute path the tool can read. */
        path: z.string(),
        text: z.string().min(1),
        /** The script lines a paragraph take covers, checked one by one. */
        lines: z.array(z.object({ id: z.string(), text: z.string().min(1) })).optional(),
      }),
    )
    .min(1),
  /** Names the recogniser can't spell: dictionary words and the parts of how they're said. */
  hardWords: z.array(z.string()).default([]),
  voice: z
    .object({ msPerLetter: z.number().positive().optional(), ref: voiceRefSchema.optional() })
    .optional(),
  targetWps: z.number().positive().optional(),
  recordings: z.array(z.string()).min(1).optional(),
  transcribe: z.boolean().optional(),
  device: z.string().optional(),
});
export type VoiceQcInput = z.input<typeof voiceQcInputSchema>;

/** One line of a multi-line take, measured on its own as the build will cut it. */
const lineMeasureSchema = z.object({ id: z.string(), drawl: drawlSchema, effort: effortSchema });

export const takeQcSchema = z.object({
  id: z.string(),
  transcript: z.string(),
  peaks: z.array(z.number()).optional(),
  words: z.array(alignedWordSchema).optional(),
  wer: z.number(),
  mismatch: z.array(z.string()),
  duration: z.number(),
  wordsPerSec: z.number(),
  pitchSemitonesSd: z.number(),
  longestPause: z.number(),
  score: z.number(),
  drawl: drawlSchema,
  effort: effortSchema,
  lineIssues: z.array(z.string()),
  /** Absent in results recorded before the line measurements were kept. */
  lines: z.array(lineMeasureSchema).optional(),
  health: z.object({
    peakDbfs: z.number(),
    noiseFloorDbfs: z.number(),
    sampleRate: z.number().int(),
    issues: z.array(z.string()),
  }),
  pass: z.boolean(),
});
export type TakeQc = z.infer<typeof takeQcSchema>;

export const voiceQcOutputSchema = z.object({ takes: z.array(takeQcSchema) });

export const voiceRankInputSchema = z.object({
  takes: z.array(
    takeQcSchema
      .pick({
        id: true,
        wer: true,
        mismatch: true,
        wordsPerSec: true,
        longestPause: true,
        score: true,
      })
      .extend({
        drawl: drawlSchema.optional(),
        effort: effortSchema.optional(),
        lineIssues: z.array(z.string()).optional(),
        lines: z.array(lineMeasureSchema).optional(),
      }),
  ),
  hardWords: z.array(z.string()).default([]),
  voiceRef: voiceRefSchema.optional(),
});
export type VoiceRankInput = z.input<typeof voiceRankInputSchema>;

export const voiceRankOutputSchema = z.object({
  /** Passing takes, best first. */
  ranked: z.array(z.string()),
  chosen: z.string().nullable(),
  /** When nothing passed: the least-wrong take, for the creator to judge. Never chosen automatically. */
  leastBad: z.string().nullable(),
  takes: z.array(
    z.object({
      id: z.string(),
      pass: z.boolean(),
      effortIssues: z.array(z.string()),
      lineIssues: z.array(z.string()),
    }),
  ),
});

export const voiceBuildInputSchema = z.object({
  paragraphs: z
    .array(
      z.object({
        id: z.string(),
        /** An absolute path to the chosen take. */
        take: z.string(),
        lines: z
          .array(
            z.object({
              id: z.string(),
              text: z.string().min(1),
              section: z.string(),
              replacement: z.string().optional(),
              reuse: z
                .object({
                  file: z.string(),
                  words: z.array(alignedWordSchema),
                  warnings: z.array(z.string()),
                })
                .optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  /** An absolute folder for the mastered paragraphs, the line clips and the narration. */
  outDir: z.string(),
  voice: z
    .object({ msPerLetter: z.number().positive().optional(), ref: voiceRefSchema.optional() })
    .optional(),
  targetLufs: z.number().optional(),
  preserveGaps: z.boolean().optional(),
});
export type VoiceBuildInput = z.input<typeof voiceBuildInputSchema>;

export const voiceBuildOutputSchema = z.object({
  peaks: z.array(z.number()),
  lines: z.array(
    z.object({
      id: z.string(),
      para: z.string(),
      words: z.array(alignedWordSchema),
      file: z.string(),
      start: z.number(),
      duration: z.number(),
      /** Drawl or a low voice found again in the built clip. */
      warnings: z.array(z.string()),
    }),
  ),
  wav: z.string(),
  mp3: z.string(),
  duration: z.number(),
});

export const alignInputSchema = z.object({
  clips: z.array(z.object({ id: z.string(), path: z.string(), text: z.string().min(1) })).min(1),
  device: z.string().optional(),
});
export type AlignInput = z.input<typeof alignInputSchema>;

export const alignOutputSchema = z.object({
  clips: z.array(
    z.object({
      id: z.string(),
      duration: z.number(),
      words: z.array(alignedWordSchema),
      problems: z.array(z.string()),
    }),
  ),
});

export const selftestInputSchema = z.object({
  steps: z.number().int().min(0),
  sleepMs: z.number().int().min(0).optional(),
  fail: z.enum(["validation", "crash"]).optional(),
  echo: z.unknown().optional(),
});
export const selftestOutputSchema = z.object({ echo: z.unknown().optional() });

/** Every tool, by the name the command line takes. */
// ─── Sound (F17): video-studio's mix.py, mask_scan.py, music_map.py and music_vocals.py ─────

const word = z.object({ w: z.string(), s: z.number(), e: z.number() });
export const mixInputSchema = z.object({
  clock: z.object({
    fps: z.int().positive(),
    lines: z.array(
      z.object({
        id: z.string(),
        start: z.number().nonnegative(),
        duration: z.number().positive(),
        sourceStart: z.number().nonnegative(),
        words: z.array(word),
      }),
    ),
    title: z.object({ startF: z.int(), endF: z.int() }).nullable().optional(),
    cues: z.array(z.object({ name: z.string(), frame: z.int() })).optional(),
    totalFrames: z.int().positive(),
  }),
  narration: z.string(),
  sfxCues: z.record(z.string(), z.unknown()).optional(),
  musicCues: z.record(z.string(), z.unknown()).nullable().optional(),
  sounds: z.record(z.string(), z.object({ path: z.string(), meta: z.record(z.string(), z.unknown()).optional() })), // prettier-ignore
  music: z.record(z.string(), z.string()),
  outDir: z.string(),
  mux: z.string().optional(),
});
export const mixOutputSchema = z.object({
  wav: z.string(),
  stems: z.record(z.string(), z.string()),
  lufs: z.number(),
  tp: z.number(),
  duration: z.number(),
  report: z.array(
    z.object({ t: z.number(), kind: z.string(), sound: z.string(), cue: z.string(), lvl: z.number(), peak: z.number() }), // prettier-ignore
  ),
  meta: z.record(z.string(), z.record(z.string(), z.unknown())),
  masking: z.object({
    speechWindows: z.int(),
    sfxClosePct: z.number(),
    sfxWorst: z.array(z.object({ t: z.number(), gap: z.number() })),
    musicUnder: z.array(z.number()).optional(),
  }),
  warnings: z.array(z.string()),
  mux: z.string().optional(),
});
export const soundAnalyseInputSchema = z.object({
  files: z.array(
    z.object({ name: z.string(), path: z.string(), kind: z.enum(["sfx", "music"]), vocals: z.boolean().optional() }), // prettier-ignore
  ),
  device: z.enum(["cuda", "cpu"]).optional(),
});
export const soundAnalyseOutputSchema = z.object({
  files: z.array(
    z.object({ name: z.string(), kind: z.enum(["sfx", "music"]), meta: z.record(z.string(), z.unknown()) }), // prettier-ignore
  ),
});

export const TOOL_SCHEMAS = {
  video_studio: {
    input: z.object({
      outDir: z.string(),
      format: z.enum(["short", "explainer"]),
      takeCount: z.int().min(1).max(10),
      speaker: z.string(),
      style: z.string(),
      hardWords: z.array(z.string()),
      respell: z.record(z.string(), z.string()),
      redo: z.boolean(),
      previousTakes: z.int().nonnegative().default(0),
      ref: voiceRefSchema.optional(),
      groups: z
        .array(
          z.object({
            number: z.int().positive(),
            lines: z
              .array(z.object({ id: z.uuid(), section: z.string(), text: z.string().min(1) }))
              .min(1),
          }),
        )
        .min(1),
    }),
    output: z.object({
      ref: voiceRefSchema,
      tracks: z
        .array(
          z.object({
            lineIds: z.array(z.uuid()),
            selected: z.uuid(),
            takes: z.array(takeQcSchema.extend({ id: z.uuid(), seed: z.int() })).min(1),
          }),
        )
        .min(1),
      master: z
        .object({
          lines: z.array(
            voiceBuildOutputSchema.shape.lines.element.omit({ para: true, file: true }),
          ),
          peaks: z.array(z.number()),
          duration: z.number().positive(),
        })
        .optional(),
    }),
  },
  voice_qc: { input: voiceQcInputSchema, output: voiceQcOutputSchema },
  voice_rank: { input: voiceRankInputSchema, output: voiceRankOutputSchema },
  voice_build: { input: voiceBuildInputSchema, output: voiceBuildOutputSchema },
  align: { input: alignInputSchema, output: alignOutputSchema },
  selftest: { input: selftestInputSchema, output: selftestOutputSchema },
  render_qc: {
    input: z.object({
      master: z.string(),
      mix: z.string(),
      frames: z.int().positive(),
      fps: z.int().positive(),
      width: z.int().positive(),
      height: z.int().positive(),
      joins: z.array(z.int()),
      labels: z.array(z.object({ text: z.string(), frame: z.int() })),
      lines: z.array(z.object({ text: z.string(), start: z.number(), end: z.number() })),
    }),
    output: z.object({ checks: z.array(checkSchema) }),
  },
  mix: { input: mixInputSchema, output: mixOutputSchema },
  sound_analyse: { input: soundAnalyseInputSchema, output: soundAnalyseOutputSchema },
} as const;
export type ToolName = keyof typeof TOOL_SCHEMAS;
export type ToolInput<T extends ToolName> = z.input<(typeof TOOL_SCHEMAS)[T]["input"]>;
export type ToolOutput<T extends ToolName> = z.infer<(typeof TOOL_SCHEMAS)[T]["output"]>;
