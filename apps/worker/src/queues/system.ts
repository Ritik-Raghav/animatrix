import type { Job } from "bullmq";
import { z } from "zod";

/** Jobs on the `system` queue: plumbing checks, not pipeline work. */
export const systemJobSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ping"), message: z.string().max(200).optional() }),
]);
export type SystemJob = z.infer<typeof systemJobSchema>;

export interface PingResult {
  pong: true;
  echo: string | null;
  workerId: string;
  at: string;
}

export const createSystemProcessor =
  (workerId: string) =>
  async (job: Job<unknown>): Promise<PingResult> => {
    const data = systemJobSchema.parse(job.data);
    switch (data.kind) {
      case "ping":
        await job.updateProgress(100);
        return { pong: true, echo: data.message ?? null, workerId, at: new Date().toISOString() };
    }
  };
