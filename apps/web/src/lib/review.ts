import type { CategorySlug } from '@vocab/shared';
import type { Dict } from './i18n/en';

export type Outcome = 'remembered' | 'difficult' | 'forgotten';
export type Bucket = 'recovery' | 'active_overdue' | 'active_today' | 'archive_overdue' | 'archive_today';

export interface ReviewCard {
  entryId: string;
  category: CategorySlug;
  term: string;
  status: string;
  bucket: Bucket;
  cycleKind: 'active' | 'archive';
  isRecovery: boolean;
  stage: number;
  kind: string;
  dueOn: string;
  daysOverdue: number;
  /** The entry's data. Hidden until the learner reveals it (AGENTS.md §12.5). */
  answer: Record<string, unknown>;
}

export interface QueueCounts {
  total: number;
  active: number;
  archive: number;
  overdue: number;
  recovery: number;
  active_overdue: number;
  active_today: number;
  archive_overdue: number;
  archive_today: number;
}

export interface TodayQueue {
  today: string;
  counts: QueueCounts;
  items: ReviewCard[];
}

export interface ReviewSession {
  id: string;
  forDate: string;
  status: 'in_progress' | 'paused' | 'completed';
  startedAt: string;
  completedAt: string | null;
  progress: { total: number; answered: number; remaining: number };
  summary: { attempts: number; remembered: number; difficult: number; forgotten: number };
  remaining: ReviewCard[];
}

export interface AttemptResult {
  attemptId: string;
  entryId: string;
  outcome: Outcome;
  entryStatus: string;
  nextReview: { stage: number; kind: string; dueOn: string; cycleKind: string } | null;
  masteryEligible: boolean;
  recoveryStarted: boolean;
}

export const OUTCOMES: readonly { value: Outcome; key: string }[] = [
  { value: 'forgotten', key: '1' },
  { value: 'difficult', key: '2' },
  { value: 'remembered', key: '3' },
];

/**
 * One idempotency key per (session, entry) answer: a retry after a network
 * failure reuses it, so the server never records the answer twice.
 */
export class AnswerKeys {
  private keys = new Map<string, string>();
  constructor(private readonly gen: () => string = () => crypto.randomUUID()) {}
  for(sessionId: string, entryId: string): string {
    const k = `${sessionId}:${entryId}`;
    let v = this.keys.get(k);
    if (!v) {
      v = this.gen();
      this.keys.set(k, v);
    }
    return v;
  }
  done(sessionId: string, entryId: string) {
    this.keys.delete(`${sessionId}:${entryId}`);
  }
}

export function percent(answered: number, total: number): number {
  return total === 0 ? 100 : Math.round((answered / total) * 100);
}

/** "Next review tomorrow", "in 3 days" etc., relative to `today` (YYYY-MM-DD). */
export function nextReviewText(r: AttemptResult, today: string, t: Dict): string {
  const nx = t.review.next;
  if (r.masteryEligible) return nx.masteryReady;
  if (!r.nextReview) return nx.none;
  const days = Math.round((Date.parse(`${r.nextReview.dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const when = days <= 0 ? nx.today : days === 1 ? nx.tomorrow : nx.inDays(days);
  return r.recoveryStarted ? nx.restart(when) : nx.normal(when);
}
