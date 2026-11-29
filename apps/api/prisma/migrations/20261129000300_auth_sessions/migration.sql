-- Phase 2: refresh-token rotation with reuse detection, session activity, learning language.
ALTER TABLE "Session" ADD COLUMN "previousTokenHash" TEXT;
ALTER TABLE "Session" ADD COLUMN "lastUsedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "Session_previousTokenHash_key" ON "Session"("previousTokenHash");
ALTER TABLE "UserSettings" ADD COLUMN "learningLanguage" TEXT NOT NULL DEFAULT 'en';
