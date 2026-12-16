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
  transcribe: z.boolean().optional(),
  device: z.string().optional(),
});
export type VoiceQcInput = z.input<typeof voiceQcInputSchema>;

export const takeQcSchema = z.object({
  id: z.string(),
  transcript: z.string(),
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
    z.object({ id: z.string(), pass: z.boolean(), effortIssues: z.array(z.string()) }),
  ),
});

export const alignInputSchema = z.object({
  clips: z.array(z.object({ id: z.string(), path: z.string(), text: z.string().min(1) })).min(1),
  device: z.string().optional(),
});
export type AlignInput = z.input<typeof alignInputSchema>;

export const alignedWordSchema = z.object({ w: z.string(), s: z.number(), e: z.number() });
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
export const TOOL_SCHEMAS = {
  voice_qc: { input: voiceQcInputSchema, output: voiceQcOutputSchema },
  voice_rank: { input: voiceRankInputSchema, output: voiceRankOutputSchema },
  align: { input: alignInputSchema, output: alignOutputSchema },
  selftest: { input: selftestInputSchema, output: selftestOutputSchema },
} as const;
export type ToolName = keyof typeof TOOL_SCHEMAS;
export type ToolInput<T extends ToolName> = z.input<(typeof TOOL_SCHEMAS)[T]["input"]>;
export type ToolOutput<T extends ToolName> = z.infer<(typeof TOOL_SCHEMAS)[T]["output"]>;
