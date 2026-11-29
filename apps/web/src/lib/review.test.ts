import { describe, expect, it } from 'vitest';
import { en } from './i18n/en';
import { fa } from './i18n/fa';
import { AnswerKeys, nextReviewText, percent, type AttemptResult } from './review';

describe('review helpers', () => {
  it('reuses the idempotency key for retries of the same answer', () => {
    let n = 0;
    const keys = new AnswerKeys(() => `key-${++n}`);
    expect(keys.for('s', 'e1')).toBe('key-1');
    expect(keys.for('s', 'e1')).toBe('key-1');
    expect(keys.for('s', 'e2')).toBe('key-2');
    keys.done('s', 'e1');
    expect(keys.for('s', 'e1')).toBe('key-3');
  });

  it('computes progress', () => {
    expect(percent(0, 0)).toBe(100);
    expect(percent(1, 3)).toBe(33);
  });

  it('describes the next review', () => {
    const base: AttemptResult = { attemptId: 'a', entryId: 'e', outcome: 'remembered', entryStatus: 'learning', nextReview: { stage: 2, kind: 'main', dueOn: '2026-12-02', cycleKind: 'active' }, masteryEligible: false, recoveryStarted: false };
    expect(nextReviewText(base, '2026-11-29', en)).toBe('Next review in 3 days.');
    expect(nextReviewText(base, '2026-11-29', fa)).toBe('مرور بعدی ۳ روز دیگر.');
    expect(nextReviewText({ ...base, nextReview: { ...base.nextReview!, dueOn: '2026-11-30' }, recoveryStarted: true }, '2026-11-29', en)).toBe('Starting over gently: next review tomorrow.');
    expect(nextReviewText({ ...base, nextReview: null, masteryEligible: true }, '2026-11-29', en)).toContain('mastery');
  });
});
