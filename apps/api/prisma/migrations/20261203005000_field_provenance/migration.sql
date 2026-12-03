-- Field provenance (D-053). Additive only.

-- AlterTable
ALTER TABLE "InboxItem" ADD COLUMN     "fieldSources" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "VocabularyEntry" ADD COLUMN     "fieldSources" JSONB NOT NULL DEFAULT '{}';


-- Pending inbox items found by AI and not edited: their fields are the AI's.
UPDATE "InboxItem"
SET "fieldSources" = (SELECT COALESCE(jsonb_object_agg(key, 'ai'), '{}'::jsonb) FROM jsonb_each("data"))
WHERE "source" = 'capture' AND "userEdited" = false;
