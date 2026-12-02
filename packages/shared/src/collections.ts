import { z } from 'zod';

/** Collections (D-049): the user's own nestable folders of entries. */
export const COLLECTION_MAX_DEPTH = 8;
export const COLLECTIONS_PER_USER_MAX = 1000;
export const COLLECTION_BULK_MAX = 500;
export const OCCURRENCES_PER_ENTRY_MAX = 200;

const name = z.string().trim().min(1).max(80);
const description = z.string().trim().max(500);
/** A short emoji or symbol shown beside the name. */
const icon = z.string().trim().min(1).max(8);

export const createCollectionSchema = z
  .object({
    name,
    description: description.optional(),
    icon: icon.optional(),
    parentId: z.uuid().nullable().optional(),
  })
  .strict();
export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;

export const updateCollectionSchema = z
  .object({
    name,
    description: description.nullable(),
    icon: icon.nullable(),
    /** Move under another collection, or to the top level with null. */
    parentId: z.uuid().nullable(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;

export const reorderCollectionsSchema = z
  .object({
    parentId: z.uuid().nullable(),
    orderedIds: z.array(z.uuid()).min(1).max(COLLECTIONS_PER_USER_MAX),
  })
  .strict();
export type ReorderCollectionsInput = z.infer<typeof reorderCollectionsSchema>;

export const collectionEntriesSchema = z
  .object({ entryIds: z.array(z.uuid()).min(1).max(COLLECTION_BULK_MAX) })
  .strict();
export type CollectionEntriesInput = z.infer<typeof collectionEntriesSchema>;

/** Replace the set of collections an entry belongs to. */
export const setEntryCollectionsSchema = z
  .object({ collectionIds: z.array(z.uuid()).max(100) })
  .strict();
export type SetEntryCollectionsInput = z.infer<typeof setEntryCollectionsSchema>;

export const SOURCE_KINDS = ['manual', 'text', 'url', 'file', 'image', 'audio', 'share'] as const;
export type SourceKindValue = (typeof SOURCE_KINDS)[number];

const httpUrl = z
  .url({ protocol: /^https?$/ })
  .max(2000);

export const occurrenceLocatorSchema = z
  .object({
    season: z.number().int().min(0).max(1000),
    episode: z.number().int().min(0).max(10000),
    chapter: z.string().trim().min(1).max(80),
    page: z.number().int().min(0).max(100000),
    /** Seconds into a video or audio. */
    timestamp: z.number().int().min(0).max(1_000_000),
  })
  .partial()
  .strict();
export type OccurrenceLocator = z.infer<typeof occurrenceLocatorSchema>;

export const createOccurrenceSchema = z
  .object({
    sentence: z.string().trim().min(1).max(1000).optional(),
    context: z.string().trim().min(1).max(4000).optional(),
    source: z
      .object({ kind: z.enum(SOURCE_KINDS).default('manual'), title: z.string().trim().min(1).max(200), url: httpUrl.optional() })
      .strict()
      .optional(),
    collectionId: z.uuid().optional(),
    locator: occurrenceLocatorSchema.default({}),
    url: httpUrl.optional(),
  })
  .strict()
  .refine((v) => v.sentence || v.context || v.source || v.url, 'Add a sentence, context, source or link');
export type CreateOccurrenceInput = z.infer<typeof createOccurrenceSchema>;

/** A collection as the list endpoint returns it. */
export interface CollectionDto {
  id: string;
  parentId: string | null;
  name: string;
  description: string | null;
  icon: string | null;
  depth: number;
  position: number;
  archived: boolean;
  /** Entries directly in this collection. */
  entryCount: number;
  /** Distinct entries in this collection and everything under it. */
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Display name of a collection path: "Friends › Season 1 › Episode 2". */
export function collectionTrail(names: readonly string[]): string {
  return names.join(' › ');
}
