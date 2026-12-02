-- Scoped review sessions (D-050). Existing sessions become whole-queue sessions.
-- AlterTable
ALTER TABLE "ReviewSession" ADD COLUMN     "scope" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "scopeKey" TEXT NOT NULL DEFAULT '';

