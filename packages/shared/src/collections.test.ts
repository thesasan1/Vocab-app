import { describe, expect, it } from 'vitest';
import { collectionTrail, createCollectionSchema, createOccurrenceSchema, updateCollectionSchema } from './collections.js';

describe('collection schemas', () => {
  it('trims names and rejects empty ones', () => {
    expect(createCollectionSchema.parse({ name: '  Friends ' }).name).toBe('Friends');
    expect(createCollectionSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(createCollectionSchema.safeParse({ name: 'x', parentId: 'nope' }).success).toBe(false);
  });
  it('needs at least one change and allows moving to the top level', () => {
    expect(updateCollectionSchema.safeParse({}).success).toBe(false);
    expect(updateCollectionSchema.parse({ parentId: null })).toEqual({ parentId: null });
  });
  it('accepts an occurrence with context and a locator, and only http links', () => {
    const ok = createOccurrenceSchema.parse({ sentence: 'We get along with them.', source: { title: 'Friends' }, locator: { season: 1, episode: 2, timestamp: 754 } });
    expect(ok.source?.kind).toBe('manual');
    expect(createOccurrenceSchema.safeParse({}).success).toBe(false);
    expect(createOccurrenceSchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
    expect(createOccurrenceSchema.safeParse({ url: 'https://example.com/a' }).success).toBe(true);
  });
  it('joins a trail', () => {
    expect(collectionTrail(['Friends', 'Season 1', 'Episode 2'])).toBe('Friends › Season 1 › Episode 2');
  });
});
