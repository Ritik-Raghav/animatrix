import type { Database, Prisma } from "@animatrix/db";
import {
  currentStep,
  jobErrorSchema,
  projectBriefSchema,
  RUNNABLE_STEPS,
  STEP_KINDS,
  type ProjectView,
  type StepView,
  type VersionView,
} from "@animatrix/shared";

/** Everything a project view needs, in one query. */
export const projectInclude = {
  steps: {
    include: {
      artefacts: {
        include: { currentVersion: true, _count: { select: { versions: true } } },
      },
      jobs: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  },
} satisfies Prisma.ProjectInclude;

export type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof projectInclude }>;
type VersionRow = NonNullable<ProjectRow["steps"][number]["artefacts"][number]["currentVersion"]>;

export function toVersionView(v: VersionRow): VersionView {
  return {
    id: v.id,
    n: v.n,
    content: v.content,
    createdBy: v.createdBy,
    modelUsed: v.modelUsed,
    promptVersion: v.promptVersion,
    note: v.note,
    choice: v.choice,
    approvedAt: v.approvedAt?.toISOString() ?? null,
    createdAt: v.createdAt.toISOString(),
  };
}

function toStepView(step: ProjectRow["steps"][number]): StepView {
  const artefact = step.artefacts[0];
  const job = step.jobs[0];
  const error = jobErrorSchema.safeParse(job?.error);
  return {
    id: step.id,
    kind: step.kind,
    state: step.state,
    version: step.version,
    lockedAt: step.lockedAt?.toISOString() ?? null,
    staleReason: step.staleReason,
    updatedAt: step.updatedAt.toISOString(),
    runnable: step.kind === "timeline" || RUNNABLE_STEPS.includes(step.kind),
    artefactId: artefact?.id ?? null,
    current: artefact?.currentVersion ? toVersionView(artefact.currentVersion) : null,
    versionCount: artefact?._count.versions ?? 0,
    job: job
      ? {
          id: job.id,
          state: job.state,
          progress: job.progress,
          phase: job.phase,
          error: error.success ? error.data : null,
          createdAt: job.createdAt.toISOString(),
        }
      : null,
  };
}

export function toProjectView(row: ProjectRow): ProjectView {
  const steps = [...row.steps]
    .sort((a, b) => STEP_KINDS.indexOf(a.kind) - STEP_KINDS.indexOf(b.kind))
    .map(toStepView);
  const brief = projectBriefSchema.safeParse(row.brief);
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    mode: row.mode,
    status: row.status,
    brief: brief.success
      ? brief.data
      : projectBriefSchema.parse({ topic: row.title.padEnd(3, ".") }),
    currentStep: currentStep(steps),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    steps,
  };
}

export async function findProject(db: Database, workspaceId: string, id: string) {
  return db.project.findFirst({
    where: { id, workspaceId, deletedAt: null },
    include: projectInclude,
  });
}
