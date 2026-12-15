-- AlterEnum
ALTER TYPE "ProviderStatus" ADD VALUE 'rate_limited';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "result" JSONB;

-- AlterTable
ALTER TABLE "ProviderCredential" ADD COLUMN     "statusDetail" TEXT;
