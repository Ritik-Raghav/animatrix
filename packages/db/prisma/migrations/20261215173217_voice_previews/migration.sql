-- CreateTable
CREATE TABLE "VoicePreview" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "providerCredentialId" UUID NOT NULL,
    "voiceId" TEXT NOT NULL,
    "settingsKey" TEXT NOT NULL,
    "audio" BYTEA NOT NULL,
    "durationSec" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoicePreview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VoicePreview_providerCredentialId_voiceId_settingsKey_key" ON "VoicePreview"("providerCredentialId", "voiceId", "settingsKey");

-- AddForeignKey
ALTER TABLE "VoicePreview" ADD CONSTRAINT "VoicePreview_providerCredentialId_fkey" FOREIGN KEY ("providerCredentialId") REFERENCES "ProviderCredential"("id") ON DELETE CASCADE ON UPDATE CASCADE;
