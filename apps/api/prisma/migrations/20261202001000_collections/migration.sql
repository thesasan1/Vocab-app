-- Collections, memberships, sources and occurrences (D-049). Additive only: no existing rows change.
-- CreateEnum
CREATE TYPE "SourceKind" AS ENUM ('MANUAL', 'TEXT', 'URL', 'FILE', 'IMAGE', 'AUDIO', 'SHARE');

-- CreateTable
CREATE TABLE "Collection" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "parentId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionEntry" (
    "collectionId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "addedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionEntry_pkey" PRIMARY KEY ("collectionId","entryId")
);

-- CreateTable
CREATE TABLE "VocabularySource" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "SourceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VocabularySource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VocabularyOccurrence" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "sourceId" UUID,
    "collectionId" UUID,
    "sentence" TEXT,
    "context" TEXT,
    "locator" JSONB NOT NULL DEFAULT '{}',
    "url" TEXT,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VocabularyOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Collection_userId_parentId_position_idx" ON "Collection"("userId", "parentId", "position");

-- CreateIndex
CREATE INDEX "Collection_userId_path_idx" ON "Collection"("userId", "path");

-- CreateIndex
CREATE INDEX "CollectionEntry_entryId_idx" ON "CollectionEntry"("entryId");

-- CreateIndex
CREATE INDEX "VocabularySource_userId_title_idx" ON "VocabularySource"("userId", "title");

-- CreateIndex
CREATE INDEX "VocabularyOccurrence_entryId_capturedAt_idx" ON "VocabularyOccurrence"("entryId", "capturedAt");

-- CreateIndex
CREATE INDEX "VocabularyOccurrence_userId_sourceId_idx" ON "VocabularyOccurrence"("userId", "sourceId");

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionEntry" ADD CONSTRAINT "CollectionEntry_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionEntry" ADD CONSTRAINT "CollectionEntry_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "VocabularyEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabularySource" ADD CONSTRAINT "VocabularySource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabularyOccurrence" ADD CONSTRAINT "VocabularyOccurrence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabularyOccurrence" ADD CONSTRAINT "VocabularyOccurrence_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "VocabularyEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabularyOccurrence" ADD CONSTRAINT "VocabularyOccurrence_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "VocabularySource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabularyOccurrence" ADD CONSTRAINT "VocabularyOccurrence_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Sibling names are unique per parent, ignoring case (roots share the all-zero parent key).
CREATE UNIQUE INDEX "Collection_sibling_name_key" ON "Collection"("userId", COALESCE("parentId", '00000000-0000-0000-0000-000000000000'::uuid), lower("name"));

-- Fast subtree lookups with path LIKE 'prefix/%'.
CREATE INDEX "Collection_path_prefix_idx" ON "Collection"("path" text_pattern_ops);
