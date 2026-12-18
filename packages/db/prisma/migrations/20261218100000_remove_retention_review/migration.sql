-- Retention review (step 10) was dropped from the pipeline.
DELETE FROM "Step" WHERE "kind" = 'retention';
DELETE FROM "StageModelSetting" WHERE "stage" = 'retention';
DELETE FROM "Artefact" WHERE "kind" = 'retention';
DELETE FROM "Lesson" WHERE "source" = 'retention';
UPDATE "Lesson" SET "appliesTo" = array_remove("appliesTo", 'retention') WHERE 'retention' = ANY("appliesTo");

-- AlterEnum
BEGIN;
CREATE TYPE "StepKind_new" AS ENUM ('pitches', 'research', 'hooks', 'beats', 'script', 'voice', 'timeline', 'styleframes', 'scenes', 'sound', 'render', 'publish');
ALTER TABLE "StageModelSetting" ALTER COLUMN "stage" TYPE "StepKind_new" USING ("stage"::text::"StepKind_new");
ALTER TABLE "Step" ALTER COLUMN "kind" TYPE "StepKind_new" USING ("kind"::text::"StepKind_new");
ALTER TABLE "Lesson" ALTER COLUMN "appliesTo" TYPE "StepKind_new"[] USING ("appliesTo"::text[]::"StepKind_new"[]);
ALTER TYPE "StepKind" RENAME TO "StepKind_old";
ALTER TYPE "StepKind_new" RENAME TO "StepKind";
DROP TYPE "public"."StepKind_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "ArtefactKind_new" AS ENUM ('pitches', 'research', 'hooks', 'beats', 'script', 'voice', 'timeline', 'styleframes', 'scenes', 'mix', 'render', 'qc_report', 'publish_kit');
ALTER TABLE "Artefact" ALTER COLUMN "kind" TYPE "ArtefactKind_new" USING ("kind"::text::"ArtefactKind_new");
ALTER TYPE "ArtefactKind" RENAME TO "ArtefactKind_old";
ALTER TYPE "ArtefactKind_new" RENAME TO "ArtefactKind";
DROP TYPE "public"."ArtefactKind_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "LessonSource_new" AS ENUM ('user');
ALTER TABLE "Lesson" ALTER COLUMN "source" TYPE "LessonSource_new" USING ("source"::text::"LessonSource_new");
ALTER TYPE "LessonSource" RENAME TO "LessonSource_old";
ALTER TYPE "LessonSource_new" RENAME TO "LessonSource";
DROP TYPE "public"."LessonSource_old";
COMMIT;
