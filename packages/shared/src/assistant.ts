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

/**
 * App pages the assistant may open (D-061), with their addresses. The model names a page; the
 * app maps it to a fixed address, so it can never send the learner anywhere else.
 */
export const ASSISTANT_PAGES = {
  home: '/dashboard',
  add_entry: '/notebook/new',
  notebook: '/notebook',
  review: '/review',
  practice: '/practice',
  collections: '/collections',
  inbox: '/inbox',
  analytics: '/analytics',
  notifications: '/notifications',
  settings: '/settings',
  pricing: '/pricing',
} as const;
export type AssistantPage = keyof typeof ASSISTANT_PAGES;
const PAGE_NAMES = Object.keys(ASSISTANT_PAGES) as [AssistantPage, ...AssistantPage[]];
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
  /** Read (D-060): review outcomes over the last N days — recall by category, repeated misses, recent mistakes. */
  review_insights: z.object({ days: z.number().int().min(7).max(90).default(30) }).strict(),
  /** Read (D-060): a short multiple-choice quiz from the learner's own entries, answered in the chat. Never changes the schedule. */
  make_quiz: z
    .object({
      mode: z.enum(['meaning_choice', 'complete_sentence', 'correct_version']).optional(),
      count: z.number().int().min(3).max(10).default(5),
      collectionId: uuid.optional(),
      category: z.enum(CATEGORY_SLUGS).optional(),
      focus: z.enum(['all', 'difficult', 'archive']).default('all'),
    })
    .strict(),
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
  /** Change (confirmed, D-060): move entries from one collection to another. */
  move_to_collection: z.object({ entryIds: z.array(uuid).min(1).max(50), fromCollectionId: uuid, toCollectionId: uuid }).strict().refine((a) => a.fromCollectionId !== a.toCollectionId),
  /** Change (confirmed, D-060): take entries out of a collection (they stay in the notebook). */
  remove_from_collection: z.object({ entryIds: z.array(uuid).min(1).max(50), collectionId: uuid }).strict(),
  /** Change (confirmed, D-060): set an entry's meaning, example or context; the card shows old → new. */
  update_entry: z
    .object({
      entryId: uuid,
      fields: z
        .object({ meaningEn: shortText(1000).optional(), meaningFa: shortText(1000).optional(), example: shortText(1000).optional(), context: shortText(1000).optional() })
        .strict()
        .refine((f) => Object.keys(f).length > 0),
    })
    .strict(),
  /** Change (confirmed): a new collection, optionally inside another. */
  create_collection: z.object({ name, parentId: uuid.optional() }).strict(),
  /** Link: open a review of a scope. Nothing changes until the learner reviews. */
  open_review: z.object({ collectionId: uuid.optional(), category: z.enum(CATEGORY_SLUGS).optional(), focus: z.enum(REVIEW_FOCUSES).default('all') }).strict(),
  /** Link: open practice (quizzes, sentence writing) for a scope. */
  open_practice: z.object({ collectionId: uuid.optional(), category: z.enum(CATEGORY_SLUGS).optional() }).strict(),
  /** App (D-061): open one of the app's pages. Runs at once; nothing in the notebook changes. */
  open_page: z.object({ page: z.enum(PAGE_NAMES) }).strict(),
  /** App (D-061): switch the colour theme on this device. Runs at once and is undone the same way. */
  set_theme: z.object({ theme: z.enum(['light', 'dark', 'system']) }).strict(),
  /** App (D-061): switch the interface language. Runs at once and is undone the same way. */
  set_language: z.object({ language: z.enum(['en', 'fa']) }).strict(),
} as const;

export type AssistantTool = keyof typeof assistantToolArgs;
export const ASSISTANT_TOOLS = Object.keys(assistantToolArgs) as AssistantTool[];
export const ASSISTANT_READ_TOOLS: AssistantTool[] = ['search_vocabulary', 'search_collections', 'learning_summary', 'difficult_items', 'review_insights', 'make_quiz'];
export const ASSISTANT_CHANGE_TOOLS: AssistantTool[] = ['create_entry', 'add_to_collection', 'move_to_collection', 'remove_from_collection', 'update_entry', 'create_collection'];
export const ASSISTANT_LINK_TOOLS: AssistantTool[] = ['open_review', 'open_practice'];
export const ASSISTANT_APP_TOOLS: AssistantTool[] = ['open_page', 'set_theme', 'set_language'];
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
  | {
      type: 'insights';
      days: number;
      reviews: number;
      retention: number | null;
      byCategory: { category: string; attempts: number; retention: number | null }[];
      repeated: { id: string; term: string; misses: number }[];
      recent: { id: string; term: string; outcome: string; on: string }[];
    }
  | { type: 'quiz'; mode: string; questions: { entryId: string; mode: string; prompt: string; options: string[]; optionsFa: boolean }[] }
  | { type: 'action'; actionId: string; tool: AssistantTool; summary: string }
  | { type: 'link'; kind: 'review' | 'practice'; collectionId?: string; collectionName?: string; category?: string; focus?: string }
  /** Something the app does right away when the reply arrives (D-061): open a page, switch theme or language. */
  | { type: 'app'; kind: 'page'; page: AssistantPage; href: string }
  | { type: 'app'; kind: 'theme'; theme: 'light' | 'dark' | 'system' }
  | { type: 'app'; kind: 'language'; language: 'en' | 'fa' };
