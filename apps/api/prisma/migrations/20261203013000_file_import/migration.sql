-- File import (D-057). Additive only.
ALTER TYPE "CaptureStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TABLE "Capture" ADD COLUMN "fileName" TEXT;
ALTER TABLE "Capture" ADD COLUMN "fileFormat" TEXT;
ALTER TABLE "Capture" ADD COLUMN "fileSize" INTEGER;
ALTER TABLE "Capture" ADD COLUMN "storageKey" TEXT;
ALTER TABLE "Capture" ADD COLUMN "chunkCount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Capture" ADD COLUMN "chunksDone" INTEGER NOT NULL DEFAULT 0;
-- Captures read before this change were read in one part.
UPDATE "Capture" SET "chunksDone" = 1 WHERE "status" = 'READY';
