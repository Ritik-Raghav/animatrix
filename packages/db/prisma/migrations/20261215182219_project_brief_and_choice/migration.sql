-- AlterTable
ALTER TABLE "ArtefactVersion" ADD COLUMN     "choice" INTEGER;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "brief" JSONB NOT NULL DEFAULT '{}';
