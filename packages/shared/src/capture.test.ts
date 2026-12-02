import { describe, expect, it } from 'vitest';
import { CAPTURE_ITEMS_MAX, createInboxDraftSchema, isConfident, minConfidence, splitForManualReview, validateExtraction } from './capture.js';

describe('extraction validation', () => {
  it('keeps good items, drops bad ones and unknown fields, collapses duplicates', () => {
    const r = validateExtraction({
      items: [
        { category: 'phrasal_verbs', term: 'put off', sentence: 'We put off the trip.', confidence: { category: 0.9, term: 0.8 }, data: { meaningFa: 'به تعویق انداختن', pronunciation: 'pʊt ɒf', bogus: 1 } },
        { category: 'phrasal_verbs', term: 'Put  off', data: {} },
        { category: 'idioms', term: 'x' },
        { category: 'expressions', term: '' },
        { category: 'expressions', term: 'a'.repeat(301) },
        { category: 'common_mistakes', term: 'He go to school.', data: { correctSentence: 'He goes to school.', register: 'formal' } },
      ],
    });
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toEqual({ category: 'phrasal_verbs', term: 'put off', sentence: 'We put off the trip.', confidence: { category: 0.9, term: 0.8 }, data: { meaningFa: 'به تعویق انداختن' } });
    expect(r.items[1]!.data).toEqual({ correctSentence: 'He goes to school.' });
    expect(r.rejected).toBe(3);
    expect(validateExtraction('nope')).toEqual({ items: [], rejected: 1 });
  });
  it('caps the number of items', () => {
    const items = Array.from({ length: 80 }, (_, i) => ({ category: 'expressions', term: `term ${i}` }));
    expect(validateExtraction({ items }).items).toHaveLength(CAPTURE_ITEMS_MAX);
  });
  it('splits lines for manual review when AI is off', () => {
    expect(splitForManualReview('- break the ice\n\n2. call it a day\nbreak the ice\n• hang out')).toEqual(['break the ice', 'call it a day', 'hang out']);
    expect(minConfidence({ category: 0.9, term: 0.4 })).toBe(0.4);
    expect(minConfidence({})).toBeUndefined();
  });
  it('judges confidence field by field', () => {
    expect(isConfident({ category: 0.95, term: 0.91 }, 0.9)).toBe(true);
    expect(isConfident({ category: 0.99, term: 0.5 }, 0.9)).toBe(false);
    expect(isConfident({ category: 0.99 }, 0.9)).toBe(false);
    expect(isConfident(null, 0.7)).toBe(false);
  });
  it('accepts a bare Quick Add draft', () => {
    expect(createInboxDraftSchema.parse({ term: 'on the fence' })).toEqual({ term: 'on the fence', data: {}, collectionIds: [] });
    expect(createInboxDraftSchema.safeParse({ term: ' ' }).success).toBe(false);
  });
});
