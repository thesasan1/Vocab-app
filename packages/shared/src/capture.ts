import { z } from 'zod';
import { validateAiSuggestions } from './ai.js';
import { CATEGORY_SLUGS, categoryFields, type CategorySlug } from './categories.js';
import { normalizeTerm } from './vocabulary.js';

/**
 * Smart Capture and the Learning Inbox (expansion §4–5, D-051). Pasted text is split into
 * candidate items by the AI (or line by line when AI is off). Items wait in the inbox until
 * the learner approves them; nothing reaches the notebook on its own.
 */
export const CAPTURE_TEXT_MAX = 20_000;
export const CAPTURE_ITEMS_MAX = 50;
export const LOW_CONFIDENCE = 0.6;
/** How much the AI may do on its own (D-052). "assisted" is the safe default. */
export const AUTOMATION_LEVELS = ['assisted', 'smart', 'auto'] as const;
export type AutomationLevel = (typeof AUTOMATION_LEVELS)[number];
export const DEFAULT_AUTO_SAVE_CONFIDENCE = 0.9;
export const INBOX_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

const TERM_MAX: Record<CategorySlug, number> = { expressions: 300, phrasal_verbs: 300, common_mistakes: 1000 };
/** Never extracted: pronunciation is not fabricated; notes are the learner's own. */
const NOT_EXTRACTED = new Set(['pronunciation', 'notes']);

export const captureTextSchema = z
  .object({
    text: z.string().trim().min(1).max(CAPTURE_TEXT_MAX),
    sourceTitle: z.string().trim().min(1).max(200).optional(),
    collectionId: z.uuid().optional(),
  })
  .strict();
export type CaptureTextInput = z.infer<typeof captureTextSchema>;

const confidence = z.number().min(0).max(1);
const rawItemSchema = z.object({
  category: z.enum(CATEGORY_SLUGS),
  term: z.string().trim().min(1).max(1000),
  sentence: z.string().trim().max(1000).nullish(),
  confidence: z.object({ category: confidence, term: confidence }).partial().default({}),
  data: z.record(z.string(), z.unknown()).default({}),
});

export interface ExtractedItem {
  category: CategorySlug;
  term: string;
  sentence: string | null;
  confidence: { category?: number; term?: number };
  data: Record<string, unknown>;
}

/**
 * Validate an extraction response item by item, so one bad item never drops the rest.
 * Data fields go through the category's own schema; duplicates inside one capture collapse.
 */
export function validateExtraction(raw: unknown): { items: ExtractedItem[]; rejected: number } {
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : null;
  if (!list) return { items: [], rejected: 1 };
  const items: ExtractedItem[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const value of list.slice(0, CAPTURE_ITEMS_MAX * 2)) {
    const p = rawItemSchema.safeParse(value);
    if (!p.success || p.data.term.length > TERM_MAX[p.data.category]) {
      rejected++;
      continue;
    }
    const key = `${p.data.category}:${normalizeTerm(p.data.term)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const allowed = categoryFields(p.data.category).filter((f) => !NOT_EXTRACTED.has(f));
    const { suggestions } = validateAiSuggestions(p.data.category, p.data.data, { allowedFields: allowed });
    items.push({ category: p.data.category, term: p.data.term, sentence: p.data.sentence || null, confidence: p.data.confidence, data: suggestions });
    if (items.length === CAPTURE_ITEMS_MAX) break;
  }
  return { items, rejected };
}

/** AI off: one candidate per non-empty line, category left for the learner to choose. */
export function splitForManualReview(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const term = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    if (!term || term.length > 1000) continue;
    const k = normalizeTerm(term);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(term);
    if (out.length === CAPTURE_ITEMS_MAX) break;
  }
  return out;
}

/** The lowest confidence an item carries (undefined when none was given). */
export function minConfidence(c: { category?: number; term?: number } | null | undefined): number | undefined {
  const v = [c?.category, c?.term].filter((x): x is number => typeof x === 'number');
  return v.length ? Math.min(...v) : undefined;
}

export const updateInboxItemSchema = z
  .object({
    category: z.enum(CATEGORY_SLUGS).optional(),
    term: z.string().trim().min(1).max(1000).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    sentence: z.string().trim().max(1000).nullable().optional(),
    collectionIds: z.array(z.uuid()).max(100).optional(),
  })
  .strict();
export type UpdateInboxItemInput = z.infer<typeof updateInboxItemSchema>;

export const approveInboxItemSchema = z
  .object({
    /** The term is already in the notebook: add this sentence there as another context instead. */
    addToExisting: z.boolean().default(false),
  })
  .strict();

export const batchInboxSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) }).strict();

export const listInboxQuerySchema = z
  .object({
    status: z.enum(INBOX_STATUSES).default('pending'),
    captureId: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListInboxQuery = z.infer<typeof listInboxQuerySchema>;

/**
 * Field-level confidence check (D-052): every field the AI scored must reach the threshold,
 * and both the category and the term must have been scored. One weak field is enough to say no.
 */
export function isConfident(c: { category?: number; term?: number } | null | undefined, threshold: number): boolean {
  return typeof c?.category === 'number' && typeof c?.term === 'number' && c.category >= threshold && c.term >= threshold;
}

/** Quick Add "save for later": only the term is needed; the rest can be filled in the inbox. */
export const createInboxDraftSchema = z
  .object({
    term: z.string().trim().min(1).max(1000),
    category: z.enum(CATEGORY_SLUGS).optional(),
    data: z.record(z.string(), z.unknown()).default({}),
    sentence: z.string().trim().max(1000).optional(),
    collectionIds: z.array(z.uuid()).max(100).default([]),
  })
  .strict();
export type CreateInboxDraftInput = z.infer<typeof createInboxDraftSchema>;
