import { z } from 'zod';
import { CATEGORY_SLUGS } from './categories.js';
import { REVIEW_FOCUSES } from './scope.js';
import { ENTRY_STATUSES } from './vocabulary.js';

/**
 * The learning assistant's tool layer (D-059). The model never touches the database: it can only
 * ask for one of these tools, with arguments that must pass these schemas. The server checks
 * ownership of every id, runs read tools itself, and turns change tools into proposals the
 * learner confirms.
 */
const uuid = z.uuid();
const name = z.string().trim().min(1).max(120);
const shortText = (max: number) => z.string().trim().min(1).max(max);

export const assistantToolArgs = {
  /** Read: entries matching words, a category, a collection, a status, or not reviewed for N days. */
  search_vocabulary: z
    .object({
      query: shortText(200).optional(),
      category: z.enum(CATEGORY_SLUGS).optional(),
      collectionId: uuid.optional(),
      status: z.enum(ENTRY_STATUSES).optional(),
      notReviewedDays: z.number().int().min(1).max(365).optional(),
      limit: z.number().int().min(1).max(20).default(10),
    })
    .strict(),
  /** Read: the learner's collections, optionally filtered by name. */
  search_collections: z.object({ query: shortText(120).optional() }).strict(),
  /** Read: streak, totals, 30-day recall, items due today. */
  learning_summary: z.object({}).strict(),
  /** Read: the items most often forgotten or found difficult. */
  difficult_items: z.object({ limit: z.number().int().min(1).max(10).default(5) }).strict(),
  /** Change (confirmed): a new notebook entry. */
  create_entry: z
    .object({
      term: shortText(200),
      category: z.enum(CATEGORY_SLUGS),
      meaningEn: shortText(1000).optional(),
      meaningFa: shortText(1000).optional(),
      example: shortText(1000).optional(),
      collectionId: uuid.optional(),
    })
    .strict(),
  /** Change (confirmed): file existing entries in a collection. */
  add_to_collection: z.object({ entryIds: z.array(uuid).min(1).max(50), collectionId: uuid }).strict(),
  /** Change (confirmed): a new collection, optionally inside another. */
  create_collection: z.object({ name, parentId: uuid.optional() }).strict(),
  /** Link: open a review of a scope. Nothing changes until the learner reviews. */
  open_review: z.object({ collectionId: uuid.optional(), category: z.enum(CATEGORY_SLUGS).optional(), focus: z.enum(REVIEW_FOCUSES).default('all') }).strict(),
  /** Link: open practice (quizzes, sentence writing) for a scope. */
  open_practice: z.object({ collectionId: uuid.optional(), category: z.enum(CATEGORY_SLUGS).optional() }).strict(),
} as const;

export type AssistantTool = keyof typeof assistantToolArgs;
export const ASSISTANT_TOOLS = Object.keys(assistantToolArgs) as AssistantTool[];
export const ASSISTANT_READ_TOOLS: AssistantTool[] = ['search_vocabulary', 'search_collections', 'learning_summary', 'difficult_items'];
export const ASSISTANT_CHANGE_TOOLS: AssistantTool[] = ['create_entry', 'add_to_collection', 'create_collection'];
export const ASSISTANT_LINK_TOOLS: AssistantTool[] = ['open_review', 'open_practice'];
export type AssistantToolArgs<T extends AssistantTool> = z.infer<(typeof assistantToolArgs)[T]>;
export type AssistantCall = { [T in AssistantTool]: { tool: T; args: AssistantToolArgs<T> } }[AssistantTool];

export const ASSISTANT_MAX_CALLS = 4;
export const ASSISTANT_MESSAGE_MAX = 2000;

export interface AssistantPlan {
  reply: string;
  calls: AssistantCall[];
  /** The model wants to read the results of its read tools before answering (one more AI request). */
  followUp: boolean;
  rejected: { tool: string; reason: string }[];
}

/**
 * Validates what the model returned: `{reply, calls: [{tool, args}], followUp}`. Unknown tools and
 * bad arguments are dropped and reported; at most ASSISTANT_MAX_CALLS calls are kept.
 */
export function validateAssistantPlan(raw: unknown): AssistantPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const reply = typeof o.reply === 'string' ? o.reply.trim().slice(0, 4000) : '';
  const calls: AssistantCall[] = [];
  const rejected: AssistantPlan['rejected'] = [];
  for (const c of Array.isArray(o.calls) ? o.calls : []) {
    const tool = c && typeof c === 'object' ? (c as { tool?: unknown }).tool : undefined;
    if (typeof tool !== 'string' || !(tool in assistantToolArgs)) {
      rejected.push({ tool: String(tool).slice(0, 60), reason: 'unknown tool' });
      continue;
    }
    const parsed = assistantToolArgs[tool as AssistantTool].safeParse((c as { args?: unknown }).args ?? {});
    if (!parsed.success) {
      rejected.push({ tool, reason: 'invalid arguments' });
      continue;
    }
    if (calls.length >= ASSISTANT_MAX_CALLS) {
      rejected.push({ tool, reason: 'too many calls' });
      continue;
    }
    calls.push({ tool, args: parsed.data } as AssistantCall);
  }
  if (!reply && calls.length === 0) return null;
  return { reply, calls, followUp: o.followUp === true, rejected };
}

/** Where the learner is when asking; the server checks the ids belong to them. */
export const assistantContextSchema = z
  .object({
    path: z.string().trim().max(200).regex(/^\/[\w\-/]*$/),
    entryId: uuid.optional(),
    collectionId: uuid.optional(),
  })
  .strict();
export type AssistantContext = z.infer<typeof assistantContextSchema>;

export const assistantMessageSchema = z
  .object({
    conversationId: uuid.optional(),
    message: z.string().trim().min(1).max(ASSISTANT_MESSAGE_MAX),
    context: assistantContextSchema.optional(),
    /** The app's language: the reply is written in it. */
    language: z.enum(['en', 'fa']).default('en'),
  })
  .strict();
export type AssistantMessageInput = z.infer<typeof assistantMessageSchema>;

/** What the app shows under an assistant reply. Built by the server from real data. */
export type AssistantCard =
  | { type: 'entries'; title: string; total: number; items: { id: string; term: string; category: string; status: string; meaning: string | null }[] }
  | { type: 'collections'; items: { id: string; name: string; path: string; entryCount: number }[] }
  | { type: 'summary'; streak: number; total: number; dueToday: number; reviews30: number; retention30: number | null }
  | { type: 'difficult'; items: { id: string; term: string; category: string; forgotten: number; difficult: number }[] }
  | { type: 'action'; actionId: string; tool: AssistantTool; summary: string }
  | { type: 'link'; kind: 'review' | 'practice'; collectionId?: string; collectionName?: string; category?: string; focus?: string };
