import { describe, expect, it } from 'vitest';
import { idempotencyKeySchema, masteryEvidenceSchema, submitReviewSchema } from './reviews.js';

describe('review schemas', () => {
  it('accepts the three outcomes only', () => {
    expect(submitReviewSchema.safeParse({ outcome: 'remembered' }).success).toBe(true);
    expect(submitReviewSchema.safeParse({ outcome: 'easy' }).success).toBe(false);
    expect(submitReviewSchema.safeParse({ outcome: 'difficult', reviewedAt: '2026-01-01' }).success).toBe(false);
  });

  it('validates idempotency keys and mastery evidence', () => {
    expect(idempotencyKeySchema.safeParse('3f1c2a9e-0d1b-4c55-9a77-0b2f1e1d2c3b').success).toBe(true);
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('has spaces in it').success).toBe(false);
    expect(masteryEvidenceSchema.safeParse({ meaningRecalled: true, structureUnderstood: true, exampleSentence: '  ', usageDemonstrated: true }).success).toBe(false);
  });
});
