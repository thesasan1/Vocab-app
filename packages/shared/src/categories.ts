import { z } from 'zod';

/**
 * Category-specific vocabulary schemas (AGENTS.md §5.3–5.5).
 *
 * Storage strategy (see DECISIONS.md D-004): each entry stores its primary
 * term in a relational column (searchable, indexed) and its category fields in
 * a validated JSONB `data` column. These Zod schemas are the single source of
 * truth for validation on the API, form typing on the web app, and AI output
 * validation. Each schema carries a `schemaVersion` for future migrations.
 */

export const CATEGORY_SLUGS = ['expressions', 'phrasal_verbs', 'common_mistakes'] as const;
export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

export const REGISTERS = ['formal', 'informal', 'neutral'] as const;
export const registerSchema = z.enum(REGISTERS);

const text = (max = 500) => z.string().trim().min(1).max(max);
const optText = (max = 1000) => z.string().trim().max(max).optional();
const list = (max = 20) => z.array(text(300)).max(max).optional();

export const expressionDataSchema = z
  .object({
    meaningFa: optText(),
    meaningEn: optText(),
    example: optText(),
    additionalExample: optText(),
    context: optText(),
    register: registerSchema.optional(),
    commonCombinations: list(),
    relatedExpressions: list(),
    pronunciation: optText(200),
    notes: optText(4000),
  })
  .strict();

export const phrasalVerbDataSchema = z
  .object({
    meaningFa: optText(),
    explanationEn: optText(),
    verbPattern: optText(200),
    transitivity: z.enum(['transitive', 'intransitive', 'both']).optional(),
    separability: z.enum(['separable', 'inseparable', 'both', 'not_applicable']).optional(),
    example: optText(),
    additionalExamples: list(),
    commonObjects: list(),
    synonyms: list(),
    relatedPhrasalVerbs: list(),
    register: registerSchema.optional(),
    pronunciation: optText(200),
    notes: optText(4000),
  })
  .strict();

export const commonMistakeDataSchema = z
  .object({
    correctSentence: optText(),
    explanationFa: optText(2000),
    explanationEn: optText(2000),
    grammarRule: optText(1000),
    whyItHappens: optText(2000),
    additionalCorrectExamples: list(),
    relatedMistakes: list(),
  })
  .strict();

export const categoryDataSchemas = {
  expressions: expressionDataSchema,
  phrasal_verbs: phrasalVerbDataSchema,
  common_mistakes: commonMistakeDataSchema,
} as const satisfies Record<CategorySlug, z.ZodTypeAny>;

export type ExpressionData = z.infer<typeof expressionDataSchema>;
export type PhrasalVerbData = z.infer<typeof phrasalVerbDataSchema>;
export type CommonMistakeData = z.infer<typeof commonMistakeDataSchema>;
export type CategoryData<C extends CategorySlug> = z.infer<(typeof categoryDataSchemas)[C]>;

export interface CategoryDefinition {
  slug: CategorySlug;
  name: string;
  /** Label of the primary term field. */
  termLabel: string;
  schemaVersion: number;
}

export const CATEGORIES: readonly CategoryDefinition[] = [
  { slug: 'expressions', name: 'Expressions & Collocations', termLabel: 'Expression', schemaVersion: 1 },
  { slug: 'phrasal_verbs', name: 'Phrasal Verbs', termLabel: 'Phrasal verb', schemaVersion: 1 },
  { slug: 'common_mistakes', name: 'Common Mistakes', termLabel: 'Incorrect sentence', schemaVersion: 1 },
];

export const tagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u, 'Tags may contain letters, numbers, spaces, - and _');

/** Request body for creating an entry, discriminated by category. */
/** The values the AI proposed for fields the learner accepted (D-053); the server compares them to what was saved. */
export const aiValuesSchema = z.record(z.string().max(64), z.unknown()).optional();

export const createEntrySchema = z.discriminatedUnion('category', [
  z.object({ category: z.literal('expressions'), term: text(300), data: expressionDataSchema, tags: z.array(tagSchema).max(20).default([]), collectionIds: z.array(z.uuid()).max(100).default([]), aiValues: aiValuesSchema }),
  z.object({ category: z.literal('phrasal_verbs'), term: text(300), data: phrasalVerbDataSchema, tags: z.array(tagSchema).max(20).default([]), collectionIds: z.array(z.uuid()).max(100).default([]), aiValues: aiValuesSchema }),
  z.object({ category: z.literal('common_mistakes'), term: text(1000), data: commonMistakeDataSchema, tags: z.array(tagSchema).max(20).default([]), collectionIds: z.array(z.uuid()).max(100).default([]), aiValues: aiValuesSchema }),
]);
export type CreateEntryInput = z.infer<typeof createEntrySchema>;
/** What callers may pass before defaults apply (tags and collections optional). */
export type CreateEntryArgs = z.input<typeof createEntrySchema>;

export function parseCategoryData<C extends CategorySlug>(category: C, data: unknown): CategoryData<C> {
  return categoryDataSchemas[category].parse(data) as CategoryData<C>;
}

/** Field names of a category's data schema, in declaration order. */
export function categoryFields(category: CategorySlug): string[] {
  return Object.keys(categoryDataSchemas[category].shape);
}
