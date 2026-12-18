-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "speechId" UUID;

-- CreateTable
CREATE TABLE "Speech" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Speech_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Speech_workspaceId_deletedAt_updatedAt_idx" ON "Speech"("workspaceId", "deletedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "Job_speechId_idx" ON "Job"("speechId");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_speechId_fkey" FOREIGN KEY ("speechId") REFERENCES "Speech"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Speech" ADD CONSTRAINT "Speech_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

