-- Layered duplicate detection (D-054). Additive only.
-- pg_trgm lives in its own schema unless the database already has it somewhere;
-- the index and the queries find its schema at run time, whatever the search_path.
CREATE SCHEMA IF NOT EXISTS "extensions";
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "extensions";

-- AlterTable
ALTER TABLE "VocabularyEntry" ADD COLUMN     "matchKey" TEXT;

-- CreateIndex
CREATE INDEX "VocabularyEntry_userId_matchKey_idx" ON "VocabularyEntry"("userId", "matchKey");


-- Layer 3: trigram similarity on the normalized term (raw index; prisma migrate diff will try to drop it).
DO $$
DECLARE s text;
BEGIN
  SELECT n.nspname INTO s FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm';
  EXECUTE format('CREATE INDEX "VocabularyEntry_termNormalized_trgm_idx" ON "VocabularyEntry" USING gin ("termNormalized" %I.gin_trgm_ops)', s);
END $$;
