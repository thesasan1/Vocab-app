import { compareLocalDates, daysBetween, type LocalDate } from './dates.js';
import type { CycleKind, PendingReview } from './types.js';

export type QueueBucket = 'recovery' | 'active_overdue' | 'active_today' | 'archive_overdue' | 'archive_today';

/** AGENTS.md §12.3 priority order. */
export const BUCKET_PRIORITY: readonly QueueBucket[] = [
  'recovery',
  'active_overdue',
  'active_today',
  'archive_overdue',
  'archive_today',
];

export interface QueueCandidate {
  entryId: string;
  cycleKind: CycleKind;
  isRecoveryCycle: boolean;
  pending: PendingReview;
}

export interface QueueItem extends QueueCandidate {
  bucket: QueueBucket;
  daysOverdue: number;
}

export interface DailyQueue {
  today: LocalDate;
  items: QueueItem[];
  counts: Record<QueueBucket, number> & { total: number; active: number; archive: number; overdue: number };
}

export function bucketFor(candidate: QueueCandidate, today: LocalDate): QueueBucket | null {
  const cmp = compareLocalDates(candidate.pending.dueOn, today);
  if (cmp > 0) return null;
  if (candidate.cycleKind === 'active' && candidate.isRecoveryCycle) return 'recovery';
  if (candidate.cycleKind === 'active') return cmp < 0 ? 'active_overdue' : 'active_today';
  return cmp < 0 ? 'archive_overdue' : 'archive_today';
}

/**
 * Build today's review queue from each entry's pending review. Items not yet
 * due are excluded and every entry appears at most once. Ordering is
 * deterministic: bucket priority, then oldest due date, then entry id.
 */
export function buildDailyQueue(candidates: readonly QueueCandidate[], today: LocalDate): DailyQueue {
  const seen = new Set<string>();
  const items: QueueItem[] = [];
  for (const c of candidates) {
    const bucket = bucketFor(c, today);
    if (!bucket) continue;
    if (seen.has(c.entryId)) continue;
    seen.add(c.entryId);
    items.push({ ...c, bucket, daysOverdue: Math.max(0, daysBetween(c.pending.dueOn, today)) });
  }
  items.sort((a, b) => {
    const p = BUCKET_PRIORITY.indexOf(a.bucket) - BUCKET_PRIORITY.indexOf(b.bucket);
    if (p !== 0) return p;
    const d = compareLocalDates(a.pending.dueOn, b.pending.dueOn);
    if (d !== 0) return d;
    return a.entryId < b.entryId ? -1 : a.entryId > b.entryId ? 1 : 0;
  });
  return { today, items, counts: countQueue(items) };
}

/** Bucket counts for any list of queue items (a whole queue or a narrowed one). */
export function countQueue(items: readonly QueueItem[]): DailyQueue['counts'] {
  const counts = {
    recovery: 0,
    active_overdue: 0,
    active_today: 0,
    archive_overdue: 0,
    archive_today: 0,
    total: items.length,
    active: 0,
    archive: 0,
    overdue: 0,
  };
  for (const i of items) {
    counts[i.bucket] += 1;
    if (i.cycleKind === 'active') counts.active += 1;
    else counts.archive += 1;
    if (i.daysOverdue > 0) counts.overdue += 1;
  }
  return counts;
}
