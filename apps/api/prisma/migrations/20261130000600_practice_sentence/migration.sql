-- Sentence-writing practice with AI feedback (D-029).
ALTER TYPE "PracticeMode" ADD VALUE 'SENTENCE';
ALTER TABLE "PracticeAttempt" ADD COLUMN "sentence" TEXT, ADD COLUMN "feedback" JSONB;
