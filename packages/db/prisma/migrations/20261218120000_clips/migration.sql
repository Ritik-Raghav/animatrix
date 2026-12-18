-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "clipId" UUID;

-- CreateTable
CREATE TABLE "Clip" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "script" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'explainer',
    "content" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Clip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Clip_workspaceId_deletedAt_updatedAt_idx" ON "Clip"("workspaceId", "deletedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "Job_clipId_idx" ON "Job"("clipId");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "Clip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clip" ADD CONSTRAINT "Clip_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

