-- Phase 3: denormalised search text (term + data values + tags), maintained by the application.
ALTER TABLE "VocabularyEntry" ADD COLUMN "searchText" TEXT NOT NULL DEFAULT '';
UPDATE "VocabularyEntry" SET "searchText" = lower("term") || ' ' || lower("data"::text);
