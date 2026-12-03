-- Merge flow (D-055). Additive only.
ALTER TYPE "EntryEventType" ADD VALUE IF NOT EXISTS 'ENTRY_MERGED';
