-- Inbox automation levels, Quick Add drafts (D-052). Additive only.
-- CreateEnum
CREATE TYPE "AutomationLevel" AS ENUM ('ASSISTED', 'SMART', 'AUTO');


-- AlterTable
ALTER TABLE "Capture" ADD COLUMN     "autoSaved" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "InboxItem" ADD COLUMN     "autoApproved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'capture';

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "autoSaveConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.9,
ADD COLUMN     "automationLevel" "AutomationLevel" NOT NULL DEFAULT 'ASSISTED';

