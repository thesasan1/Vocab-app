-- Collection suggestions for captures (D-056). Additive only.
ALTER TABLE "Capture" ADD COLUMN "collectionSuggestion" JSONB;
ALTER TABLE "Capture" ADD COLUMN "collectionSuggestionAppliedAt" TIMESTAMPTZ(3);
