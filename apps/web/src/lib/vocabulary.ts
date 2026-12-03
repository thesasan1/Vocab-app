import type { CategorySlug, EntrySort, EntryStatusValue } from '@vocab/shared';
import type { Dict } from './i18n/en';
import type { Formatters } from './i18n/config';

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
  /** Where each field came from (D-053); a missing field is the learner's own. */
  fieldSources?: Record<string, 'user' | 'ai' | 'ai_edited'>;
  tags: string[];
  status: EntryStatusValue;
  collection: 'active' | 'archive';
  nextReview: NextReview | null;
  masteryEligible: boolean;
  /** Detail view only (D-049). */
  collections?: import('./collections').EntryCollection[];
  occurrenceCount?: number;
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
  kind: FieldKind;
  /** Persian content: right-to-left with the Persian font. */
  fa?: boolean;
  /** Option values; labels come from the dictionary (`t.options`). */
  options?: readonly string[];
  /** Shown in Quick Add without expanding "More details". */
  primary?: boolean;
  /** Key into `t.form.placeholders`. */
  placeholder?: 'verbPattern';
}

const REGISTER = ['neutral', 'informal', 'formal'] as const;

export const CATEGORY_FIELDS: Record<CategorySlug, readonly FieldConfig[]> = {
  expressions: [
    { name: 'meaningFa', kind: 'text', fa: true, primary: true },
    { name: 'meaningEn', kind: 'text', primary: true },
    { name: 'example', kind: 'textarea', primary: true },
    { name: 'additionalExample', kind: 'textarea' },
    { name: 'context', kind: 'textarea' },
    { name: 'register', kind: 'select', options: REGISTER },
    { name: 'commonCombinations', kind: 'list' },
    { name: 'relatedExpressions', kind: 'list' },
    { name: 'pronunciation', kind: 'text' },
    { name: 'notes', kind: 'textarea' },
  ],
  phrasal_verbs: [
    { name: 'meaningFa', kind: 'text', fa: true, primary: true },
    { name: 'explanationEn', kind: 'text', primary: true },
    { name: 'example', kind: 'textarea', primary: true },
    { name: 'verbPattern', kind: 'text', placeholder: 'verbPattern' },
    { name: 'transitivity', kind: 'select', options: ['transitive', 'intransitive', 'both'] },
    { name: 'separability', kind: 'select', options: ['separable', 'inseparable', 'both', 'not_applicable'] },
    { name: 'additionalExamples', kind: 'list' },
    { name: 'commonObjects', kind: 'list' },
    { name: 'synonyms', kind: 'list' },
    { name: 'relatedPhrasalVerbs', kind: 'list' },
    { name: 'register', kind: 'select', options: REGISTER },
    { name: 'pronunciation', kind: 'text' },
    { name: 'notes', kind: 'textarea' },
  ],
  common_mistakes: [
    { name: 'correctSentence', kind: 'textarea', primary: true },
    { name: 'explanationFa', kind: 'textarea', fa: true, primary: true },
    { name: 'explanationEn', kind: 'textarea' },
    { name: 'grammarRule', kind: 'textarea' },
    { name: 'whyItHappens', kind: 'textarea' },
    { name: 'additionalCorrectExamples', kind: 'list' },
    { name: 'relatedMistakes', kind: 'list' },
  ],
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

export const STATUS_TONE: Record<EntryStatusValue, 'neutral' | 'accent' | 'warning' | 'success' | 'muted'> = {
  new: 'accent',
  learning: 'neutral',
  difficult: 'warning',
  mastered: 'success',
  archived: 'muted',
  reactivated: 'warning',
};

export const SORTS: readonly EntrySort[] = ['created_desc', 'created_asc', 'updated_desc', 'term_asc', 'term_desc'];

export function eventLabel(type: string, data: unknown, t: Dict): string {
  if (type === 'review_recorded' && data && typeof data === 'object' && 'outcome' in data) {
    const o = String((data as { outcome: unknown }).outcome).toLowerCase() as keyof Dict['outcomes'];
    return t.reviewedWith(t.outcomes[o] ?? o);
  }
  if (type === 'entry_merged' && data && typeof data === 'object') {
    const d = data as { mergedFrom?: { term?: string }; mergedInto?: { term?: string } };
    if (d.mergedFrom?.term) return t.dupes.mergedFrom(d.mergedFrom.term);
    if (d.mergedInto?.term) return t.dupes.mergedInto(d.mergedInto.term);
  }
  if (type === 'entry_edited') {
    const names = editedFields(data).map((c) => fieldLabel(c.field, t));
    if (names.length) return t.editedFields(names.join(t.listSeparator));
  }
  return t.events[type] ?? type.replace(/_/g, ' ');
}

export interface FieldChangeView {
  field: string;
  from: unknown;
  to: unknown;
}

/** The field-level changes an edit event recorded (D-053); older events have none. */
export function editedFields(data: unknown): FieldChangeView[] {
  const c = data && typeof data === 'object' && 'changes' in data ? (data as { changes: unknown }).changes : null;
  return Array.isArray(c) ? c.filter((x): x is FieldChangeView => !!x && typeof x === 'object' && typeof (x as FieldChangeView).field === 'string') : [];
}

export function fieldLabel(field: string, t: Dict): string {
  return field === 'term' ? t.provenance.term : (t.fields[field] ?? field);
}

/** A stored value as one line of text. */
export function valueText(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  return Array.isArray(v) ? v.map(String).join(', ') : String(v);
}

/** "Due today", "Overdue by 3 days", "Due in 2 days", "Due Dec 4". `today` is YYYY-MM-DD. */
export function dueLabel(r: Pick<NextReview, 'dueOn'>, today: string, t: Dict, fmt: Formatters): string {
  const days = Math.round((Date.parse(`${r.dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return t.due.today;
  if (days < 0) return t.due.overdueBy(-days);
  if (days === 1) return t.due.tomorrow;
  if (days < 7) return t.due.inDays(days);
  return t.due.on(fmt.day(r.dueOn));
}

/** "today", "tomorrow", "in 3 days" or a short date, for sentences like "First check-in: …". */
export function whenLabel(dueOn: string, today: string, t: Dict, fmt: Formatters): string {
  const days = Math.round((Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return t.review.next.today;
  if (days === 1) return t.review.next.tomorrow;
  if (days < 7) return t.review.next.inDays(days);
  return fmt.day(dueOn);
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
    sort: pick('sort', SORTS, 'created_desc'),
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
