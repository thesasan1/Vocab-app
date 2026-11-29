import { describe, expect, it } from 'vitest';
import { buildDailyQueue, type QueueCandidate } from './queue.js';

const c = (entryId: string, cycleKind: 'active' | 'archive', dueOn: string, isRecoveryCycle = false): QueueCandidate => ({
  entryId,
  cycleKind,
  isRecoveryCycle,
  pending: { cycleId: `cy-${entryId}`, stage: 1, kind: 'stage', targetOn: dueOn, dueOn },
});

describe('buildDailyQueue', () => {
  const today = '2026-03-10';

  it('orders by priority: recovery, overdue active, today active, overdue archive, today archive', () => {
    const q = buildDailyQueue(
      [
        c('arch-today', 'archive', today),
        c('act-today', 'active', today),
        c('arch-late', 'archive', '2026-03-01'),
        c('rec', 'active', '2026-03-10', true),
        c('act-late', 'active', '2026-03-08'),
        c('future', 'active', '2026-03-11'),
      ],
      today,
    );
    expect(q.items.map((i) => i.entryId)).toEqual(['rec', 'act-late', 'act-today', 'arch-late', 'arch-today']);
    expect(q.counts).toMatchObject({ total: 5, active: 3, archive: 2, overdue: 2, recovery: 1 });
  });

  it('excludes future items and never lists an entry twice', () => {
    const q = buildDailyQueue([c('a', 'active', today), c('a', 'active', '2026-03-09'), c('b', 'active', '2026-04-01')], today);
    expect(q.items).toHaveLength(1);
  });

  it('is deterministic for equal priority', () => {
    const q = buildDailyQueue([c('b', 'active', '2026-03-05'), c('a', 'active', '2026-03-05'), c('c', 'active', '2026-03-01')], today);
    expect(q.items.map((i) => [i.entryId, i.daysOverdue])).toEqual([
      ['c', 9],
      ['a', 5],
      ['b', 5],
    ]);
  });
});
