-- Deterministic ordering for entry timelines: events written in the same
-- transition can share occurredAt, so order by (occurredAt, seq).
ALTER TABLE "EntryEvent" ADD COLUMN "seq" BIGSERIAL NOT NULL;
CREATE UNIQUE INDEX "EntryEvent_seq_key" ON "EntryEvent"("seq");
DROP INDEX "EntryEvent_entryId_occurredAt_idx";
CREATE INDEX "EntryEvent_entryId_occurredAt_seq_idx" ON "EntryEvent"("entryId", "occurredAt", "seq");
