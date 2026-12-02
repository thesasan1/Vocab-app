import { z } from 'zod';
import { categoryDataSchemas, categoryFields, type CategorySlug } from './categories.js';

/**
 * AI output handling (AGENTS.md §7). AI output is untrusted input: it is parsed,
 * restricted to the category's known fields, and merged so that it can never
 * overwrite a value the user entered.
 */

export const AI_INPUT_MODES = ['auto', 'manual', 'hybrid'] as const;
export type AiInputMode = (typeof AI_INPUT_MODES)[number];

export const aiGenerateRequestSchema = z.object({
  category: z.enum(['expressions', 'phrasal_verbs', 'common_mistakes']),
  term: z.string().trim().min(1).max(1000),
  mode: z.enum(['auto', 'hybrid']),
  /** Existing user values (hybrid). These fields are never regenerated. */
  existing: z.record(z.string(), z.unknown()).default({}),
  /** Restrict generation to these fields (regenerate selected fields). */
  fields: z.array(z.string().max(60)).max(40).optional(),
});
export type AiGenerateRequest = z.infer<typeof aiGenerateRequestSchema>;

export interface AiValidationResult {
  /** Fields the AI produced that passed validation. */
  suggestions: Record<string, unknown>;
  /** Fields that were dropped, with the reason. */
  rejected: Array<{ field: string; reason: string }>;
  /** Free-text ambiguity note from the model, if any. */
  ambiguity?: string;
}

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

/**
 * Validate a raw model response field-by-field so that one bad field does not
 * discard the rest (partial AI failures must not block the user).
 */
export function validateAiSuggestions(category: CategorySlug, raw: unknown, opts: { allowedFields?: string[] } = {}): AiValidationResult {
  const schema = categoryDataSchemas[category];
  const known = new Set(categoryFields(category));
  const allowed = opts.allowedFields ? new Set(opts.allowedFields.filter((f) => known.has(f))) : known;
  const result: AiValidationResult = { suggestions: {}, rejected: [] };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    result.rejected.push({ field: '*', reason: 'Response is not a JSON object' });
    return result;
  }
  for (const [field, value] of Object.entries(raw as Record<string, unknown>)) {
    if (field === '_ambiguity') {
      if (typeof value === 'string' && value.trim()) result.ambiguity = value.trim().slice(0, 1000);
      continue;
    }
    if (!known.has(field)) {
      result.rejected.push({ field, reason: 'Unknown field' });
      continue;
    }
    if (!allowed.has(field) || isEmpty(value)) continue;
    const fieldSchema = (schema.shape as Record<string, z.ZodTypeAny>)[field]!;
    const parsed = fieldSchema.safeParse(value);
    if (parsed.success) result.suggestions[field] = parsed.data;
    else result.rejected.push({ field, reason: parsed.error.issues[0]?.message ?? 'Invalid value' });
  }
  return result;
}

/**
 * Merge AI suggestions into user data. A non-empty user value always wins
 * unless the field is explicitly listed in `overwrite` (user consent).
 */
export function mergeSuggestions(
  existing: Record<string, unknown>,
  suggestions: Record<string, unknown>,
  overwrite: readonly string[] = [],
): { merged: Record<string, unknown>; applied: string[]; protectedFields: string[] } {
  const merged = { ...existing };
  const applied: string[] = [];
  const protectedFields: string[] = [];
  for (const [k, v] of Object.entries(suggestions)) {
    if (!isEmpty(existing[k]) && !overwrite.includes(k)) {
      protectedFields.push(k);
      continue;
    }
    merged[k] = v;
    applied.push(k);
  }
  return { merged, applied, protectedFields };
}

/** Fields an AI call should fill: missing fields (hybrid) or an explicit subset. */
export function fieldsToGenerate(category: CategorySlug, existing: Record<string, unknown>, requested?: string[]): string[] {
  const all = categoryFields(category);
  const base = requested ? all.filter((f) => requested.includes(f)) : all;
  return requested ? base : base.filter((f) => isEmpty(existing[f]));
}
