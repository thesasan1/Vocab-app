import { CATEGORIES, type CategorySlug, type EntrySort, type EntryStatusValue } from '@vocab/shared';

/* ───────────── API shapes (mirrors apps/api vocabulary + learning DTOs) ───────────── */

export interface NextReview {
  dueOn: string;
  targetOn: string;
  stage: number;
  kind: string;
  cycleKind: string;
  isRecovery: boolean;
  isDue: boolean;
  isOverdue: boolean;
}

export interface Entry {
  id: string;
  category: CategorySlug;
  term: string;
  data: Record<string, unknown>;
  tags: string[];
  status: EntryStatusValue;
  collection: 'active' | 'archive';
  nextReview: NextReview | null;
  masteryEligible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EntryPage {
  items: Entry[];
  nextCursor: string | null;
}

export interface TagCount {
  name: string;
  count: number;
}

export interface EntryHistory {
  cycles: { id: string; kind: string; sequence: number; startedOn: string; status: string; completedStages: number; isRecovery: boolean; closedOn: string | null }[];
  attempts: { id: string; stage: number; kind: string; outcome: string; reviewedOn: string; reviewedAt: string; daysOverdue: number }[];
  events: { id: string; type: string; cycleId: string | null; attemptId: string | null; data: unknown; occurredAt: string }[];
}

/* ───────────── Category form/display configuration ───────────── */

export type FieldKind = 'text' | 'textarea' | 'list' | 'select';

export interface FieldConfig {
  name: string;
  label: string;
  kind: FieldKind;
  /** Persian content: right-to-left with the Persian font. */
  fa?: boolean;
  options?: readonly { value: string; label: string }[];
  /** Shown in Quick Add without expanding "More details". */
  primary?: boolean;
  placeholder?: string;
}

const REGISTER = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'informal', label: 'Informal' },
  { value: 'formal', label: 'Formal' },
] as const;

export const CATEGORY_FIELDS: Record<CategorySlug, readonly FieldConfig[]> = {
  expressions: [
    { name: 'meaningFa', label: 'Meaning (Persian)', kind: 'text', fa: true, primary: true },
    { name: 'meaningEn', label: 'Meaning (English)', kind: 'text', primary: true },
    { name: 'example', label: 'Example sentence', kind: 'textarea', primary: true },
    { name: 'additionalExample', label: 'Another example', kind: 'textarea' },
    { name: 'context', label: 'When to use it', kind: 'textarea' },
    { name: 'register', label: 'Register', kind: 'select', options: REGISTER },
    { name: 'commonCombinations', label: 'Common combinations', kind: 'list' },
    { name: 'relatedExpressions', label: 'Related expressions', kind: 'list' },
    { name: 'pronunciation', label: 'Pronunciation', kind: 'text' },
    { name: 'notes', label: 'Notes', kind: 'textarea' },
  ],
  phrasal_verbs: [
    { name: 'meaningFa', label: 'Meaning (Persian)', kind: 'text', fa: true, primary: true },
    { name: 'explanationEn', label: 'Explanation (English)', kind: 'text', primary: true },
    { name: 'example', label: 'Example sentence', kind: 'textarea', primary: true },
    { name: 'verbPattern', label: 'Pattern', kind: 'text', placeholder: 'e.g. put sth off' },
    {
      name: 'transitivity',
      label: 'Transitivity',
      kind: 'select',
      options: [
        { value: 'transitive', label: 'Transitive' },
        { value: 'intransitive', label: 'Intransitive' },
        { value: 'both', label: 'Both' },
      ],
    },
    {
      name: 'separability',
      label: 'Separability',
      kind: 'select',
      options: [
        { value: 'separable', label: 'Separable' },
        { value: 'inseparable', label: 'Inseparable' },
        { value: 'both', label: 'Both' },
        { value: 'not_applicable', label: 'Not applicable' },
      ],
    },
    { name: 'additionalExamples', label: 'More examples', kind: 'list' },
    { name: 'commonObjects', label: 'Common objects', kind: 'list' },
    { name: 'synonyms', label: 'Synonyms', kind: 'list' },
    { name: 'relatedPhrasalVerbs', label: 'Related phrasal verbs', kind: 'list' },
    { name: 'register', label: 'Register', kind: 'select', options: REGISTER },
    { name: 'pronunciation', label: 'Pronunciation', kind: 'text' },
    { name: 'notes', label: 'Notes', kind: 'textarea' },
  ],
  common_mistakes: [
    { name: 'correctSentence', label: 'Correct sentence', kind: 'textarea', primary: true },
    { name: 'explanationFa', label: 'Explanation (Persian)', kind: 'textarea', fa: true, primary: true },
    { name: 'explanationEn', label: 'Explanation (English)', kind: 'textarea' },
    { name: 'grammarRule', label: 'Grammar rule', kind: 'textarea' },
    { name: 'whyItHappens', label: 'Why it happens', kind: 'textarea' },
    { name: 'additionalCorrectExamples', label: 'More correct examples', kind: 'list' },
    { name: 'relatedMistakes', label: 'Related mistakes', kind: 'list' },
  ],
};

export function categoryName(slug: CategorySlug): string {
  return CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;
}

export function termLabel(slug: CategorySlug): string {
  return CATEGORIES.find((c) => c.slug === slug)?.termLabel ?? 'Term';
}

export const CATEGORY_SHORT: Record<CategorySlug, string> = {
  expressions: 'Expression',
  phrasal_verbs: 'Phrasal verb',
  common_mistakes: 'Common mistake',
};

/** The one-line gloss shown under a term in lists. */
export function entrySummary(e: Pick<Entry, 'category' | 'data'>): { text: string; fa: boolean } | null {
  const d = e.data;
  const pick = (k: string) => (typeof d[k] === 'string' && (d[k] as string).trim() ? (d[k] as string) : null);
  const order: [string, boolean][] =
    e.category === 'common_mistakes'
      ? [['correctSentence', false], ['explanationFa', true], ['explanationEn', false]]
      : [['meaningFa', true], ['meaningEn', false], ['explanationEn', false], ['example', false]];
  for (const [k, fa] of order) {
    const v = pick(k);
    if (v) return { text: v, fa };
  }
  return null;
}

/* ───────────── Form values ⇄ API data ───────────── */

export type FormValues = Record<string, string>;

/** Converts raw form strings into the category's `data` object (empties dropped, lists split by line). */
export function toEntryData(category: CategorySlug, values: FormValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of CATEGORY_FIELDS[category]) {
    const raw = (values[f.name] ?? '').trim();
    if (!raw) continue;
    out[f.name] =
      f.kind === 'list'
        ? raw
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : raw;
  }
  return out;
}

export function fromEntryData(category: CategorySlug, data: Record<string, unknown>): FormValues {
  const out: FormValues = {};
  for (const f of CATEGORY_FIELDS[category]) {
    const v = data[f.name];
    if (Array.isArray(v)) out[f.name] = v.join('\n');
    else if (typeof v === 'string') out[f.name] = v;
  }
  return out;
}

/** Splits "a, b,c" or newline-separated input into normalised, unique tags. */
export function parseTags(raw: string): string[] {
  return [...new Set(raw.split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/* ───────────── Status & timeline labels ───────────── */

export const STATUS_META: Record<EntryStatusValue, { label: string; tone: 'neutral' | 'accent' | 'warning' | 'success' | 'muted' }> = {
  new: { label: 'New', tone: 'accent' },
  learning: { label: 'Learning', tone: 'neutral' },
  difficult: { label: 'Difficult', tone: 'warning' },
  mastered: { label: 'Mastered', tone: 'success' },
  archived: { label: 'Archived', tone: 'muted' },
  reactivated: { label: 'Reactivated', tone: 'warning' },
};

export const SORT_LABELS: Record<EntrySort, string> = {
  created_desc: 'Newest first',
  created_asc: 'Oldest first',
  updated_desc: 'Recently edited',
  term_asc: 'A to Z',
  term_desc: 'Z to A',
};

const EVENT_LABELS: Record<string, string> = {
  entry_created: 'Added to notebook',
  entry_edited: 'Edited',
  cycle_started: 'Learning cycle started',
  review_recorded: 'Reviewed',
  stage_advanced: 'Moved to the next stage',
  reinforcement_scheduled: 'Extra practice scheduled',
  cycle_completed: 'Learning cycle completed',
  mastery_eligible: 'Ready for mastery check',
  mastery_confirmed: 'Mastery confirmed',
  archived: 'Moved to Archive',
  archive_retention_completed: 'Archive check passed',
  cycle_closed_forgotten: 'Cycle restarted after forgetting',
  archive_reactivated: 'Back in active learning',
  recovery_cycle_started: 'Recovery cycle started',
  status_changed: 'Status changed',
  manual_status_change: 'Status changed manually',
  correction: 'Correction recorded',
};

export function eventLabel(type: string, data?: unknown): string {
  if (type === 'review_recorded' && data && typeof data === 'object' && 'outcome' in data) {
    const o = String((data as { outcome: unknown }).outcome).toLowerCase();
    return `Reviewed: ${o === 'remembered' ? 'Remembered' : o === 'difficult' ? 'Difficult' : o === 'forgotten' ? 'Forgotten' : o}`;
  }
  return EVENT_LABELS[type] ?? type.replace(/_/g, ' ');
}

/** "Due today", "Overdue by 3 days", "Due in 2 days", "Due Dec 4". `today` is YYYY-MM-DD. */
export function dueLabel(r: NextReview, today: string): string {
  const days = Math.round((Date.parse(`${r.dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return 'Due today';
  if (days < 0) return `Overdue by ${-days} ${-days === 1 ? 'day' : 'days'}`;
  if (days === 1) return 'Due tomorrow';
  if (days < 7) return `Due in ${days} days`;
  return `Due ${new Date(`${r.dueOn}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
}

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ───────────── List filters ⇄ URL ───────────── */

export interface NotebookFilters {
  q: string;
  collection: 'all' | 'active' | 'archive';
  category: CategorySlug | '';
  status: EntryStatusValue | '';
  tag: string;
  sort: EntrySort;
}

export const DEFAULT_FILTERS: NotebookFilters = { q: '', collection: 'all', category: '', status: '', tag: '', sort: 'created_desc' };

export function filtersFromParams(p: URLSearchParams): NotebookFilters {
  const pick = <T extends string>(k: string, allowed: readonly T[], d: T): T => {
    const v = p.get(k) as T | null;
    return v && allowed.includes(v) ? v : d;
  };
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    collection: pick('collection', ['all', 'active', 'archive'] as const, 'all'),
    category: pick('category', ['', 'expressions', 'phrasal_verbs', 'common_mistakes'] as const, ''),
    status: pick('status', ['', 'new', 'learning', 'difficult', 'mastered', 'archived', 'reactivated'] as const, ''),
    tag: (p.get('tag') ?? '').slice(0, 40),
    sort: pick('sort', Object.keys(SORT_LABELS) as EntrySort[], 'created_desc'),
  };
}

/** Only non-default filters, for the page URL and the API query. */
export function filtersToParams(f: NotebookFilters): URLSearchParams {
  const p = new URLSearchParams();
  (Object.keys(DEFAULT_FILTERS) as (keyof NotebookFilters)[]).forEach((k) => {
    const v = f[k].trim();
    if (v && v !== DEFAULT_FILTERS[k]) p.set(k, v);
  });
  return p;
}

export function hasActiveFilters(f: NotebookFilters): boolean {
  return Boolean(f.q.trim() || f.category || f.status || f.tag || f.collection !== 'all');
}
