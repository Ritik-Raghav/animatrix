import type { Prisma } from "@animatrix/db";
import {
  makeTimeline,
  timelineSchema,
  timingDefaults,
  timingEditsSchema,
  type Timeline,
} from "@animatrix/shared";
import { HttpError } from "../../errors";
import { currentAudio, source } from "./narration";
import type { ProjectRow } from "./views";

// Called inside the same optimistic transaction as the voice lock or timing edit.
// Accept only word addresses and timing controls. The master supplies all text and clip lengths.
export async function writeTiming(
  tx: Prisma.TransactionClient,
  row: ProjectRow,
  edit?: { content: unknown; note: string | null; parentId: string | null },
) {
  const audio = currentAudio(row);
  const step = row.steps.find((s) => s.kind === "timeline")!;
  const previous = timelineSchema.safeParse(step.artefacts[0]?.currentVersion?.content).data;
  let content: Timeline;
  try {
    const edits = edit
      ? edit.parentId
        ? timelineSchema.parse(edit.content).edits
        : timingEditsSchema.parse(edit.content)
      : timingDefaults(audio, previous);
    if (edits.buildId !== audio.buildId)
      throw HttpError.conflict("Timing belongs to a different narration version.");
    content = makeTimeline(audio, source(row).content, edits);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw HttpError.validation(
      [],
      "Check word boundaries, cue names and pause lengths against the locked narration.",
    );
  }
  const art =
    step.artefacts[0] ??
    (await tx.artefact.create({ data: { kind: "timeline", stepId: step.id } }));
  const last = await tx.artefactVersion.aggregate({
    where: { artefactId: art.id },
    _max: { n: true },
  });
  const version = await tx.artefactVersion.create({
    data: {
      artefactId: art.id,
      n: (last._max.n ?? 0) + 1,
      parentVersionId: edit?.parentId ?? art.currentVersionId,
      content,
      createdBy: "user",
      approvedAt: new Date(),
      note: edit?.note ?? "Aligned to the locked narration",
    },
  });
  await tx.artefact.update({ where: { id: art.id }, data: { currentVersionId: version.id } });
}
