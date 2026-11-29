-- Enforce append-only learning history at the database level (AGENTS.md §11.2, §21.9).
-- UPDATE is always rejected. DELETE is only possible through account deletion
-- (ON DELETE CASCADE from "User"/"VocabularyEntry"), which is a deliberate user action.
-- Corrections must be recorded as new CORRECTION events instead.

CREATE OR REPLACE FUNCTION forbid_history_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; record a correction event instead', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ReviewAttempt_append_only"
  BEFORE UPDATE ON "ReviewAttempt"
  FOR EACH ROW
  WHEN (OLD."sessionId" IS NOT DISTINCT FROM NEW."sessionId" OR NEW."sessionId" IS NOT NULL)
  EXECUTE FUNCTION forbid_history_update();

CREATE TRIGGER "EntryEvent_append_only"
  BEFORE UPDATE ON "EntryEvent"
  FOR EACH ROW EXECUTE FUNCTION forbid_history_update();
