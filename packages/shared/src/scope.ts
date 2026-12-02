import { z } from 'zod';
import { CATEGORY_SLUGS } from './categories.js';

/**
 * What a review session or practice set draws from (expansion §9.7, §13.3).
 * A scope only narrows the existing due queue or the practice pool: it never creates
 * a schedule of its own, so an entry reviewed from a collection is the same review.
 */
export const REVIEW_FOCUSES = ['all', 'overdue', 'difficult', 'archive'] as const;
export type ReviewFocus = (typeof REVIEW_FOCUSES)[number];

const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(item).max(max));
const bool = z.preprocess((v) => (v === undefined ? undefined : v === true || v === 'true'), z.boolean());

export const learningScopeSchema = z
  .object({
    collectionIds: list(z.uuid(), 20).optional(),
    /** Include sub-collections (default). */
    nested: bool.default(true),
    category: list(z.enum(CATEGORY_SLUGS), 3).optional(),
    focus: z.enum(REVIEW_FOCUSES).default('all'),
  })
  .strict();
export type LearningScope = z.infer<typeof learningScopeSchema>;

/** True when the scope narrows nothing. */
export function isWholeScope(s: LearningScope): boolean {
  return !s.collectionIds?.length && !s.category?.length && s.focus === 'all';
}

/** Stable key for a scope ('' for the whole queue), so equal scopes resume the same session. */
export function scopeKey(s: LearningScope): string {
  if (isWholeScope(s)) return '';
  return JSON.stringify({
    c: [...new Set(s.collectionIds ?? [])].sort(),
    n: s.collectionIds?.length ? s.nested : true,
    k: [...new Set(s.category ?? [])].sort(),
    f: s.focus,
  });
}
