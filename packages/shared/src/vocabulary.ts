import { z } from 'zod';
import { CATEGORY_SLUGS, categoryDataSchemas, tagSchema, type CategorySlug } from './categories.js';

/** Request schemas for the vocabulary notebook API (AGENTS.md §5.2, §22). */

export const ENTRY_STATUSES = ['new', 'learning', 'difficult', 'mastered', 'archived', 'reactivated'] as const;
export type EntryStatusValue = (typeof ENTRY_STATUSES)[number];

export const ENTRY_SORTS = ['created_desc', 'created_asc', 'updated_desc', 'term_asc', 'term_desc'] as const;
export type EntrySort = (typeof ENTRY_SORTS)[number];

/** Max length of the primary term per category (mirrors createEntrySchema). */
export const TERM_MAX: Record<CategorySlug, number> = { expressions: 300, phrasal_verbs: 300, common_mistakes: 1000 };

const csv = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(item).max(10));

export const listEntriesQuerySchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    category: csv(z.enum(CATEGORY_SLUGS)).optional(),
    status: csv(z.enum(ENTRY_STATUSES)).optional(),
    tag: csv(tagSchema).optional(),
    /** active = everything not archived; archive = the Archive collection (§5.1). */
    collection: z.enum(['all', 'active', 'archive']).default('all'),
    /** One of the user's own collections (D-049); `nested` includes its sub-collections. */
    collectionId: z.uuid().optional(),
    nested: z.preprocess((v) => (v === undefined ? undefined : v === 'true' || v === true), z.boolean()).default(true),
    sort: z.enum(ENTRY_SORTS).default('created_desc'),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;

/** Category cannot change after creation: its learning history belongs to that category. */
export const updateEntrySchema = z
  .object({
    term: z.string().trim().min(1).max(1000),
    data: z.record(z.string(), z.unknown()),
    tags: z.array(tagSchema).max(20),
    /** Values the AI proposed for fields filled in this edit (D-053). */
    aiValues: z.record(z.string().max(64), z.unknown()),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).some((k) => k !== 'aiValues'), 'Nothing to update');
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;

/** Validates a full replacement of an entry's data for its category. */
export function validateEntryData(category: CategorySlug, data: unknown) {
  return categoryDataSchemas[category].parse(data);
}

/** Normalised form used for duplicate detection and search. */
export function normalizeTerm(term: string): string {
  return term.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Lowercased text of the term and every data value, for case-insensitive search. */
export function buildSearchText(term: string, data: unknown, tags: readonly string[] = []): string {
  const parts: string[] = [term];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(data);
  parts.push(...tags);
  return normalizeTerm(parts.join(' \u2022 '));
}
