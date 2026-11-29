import { describe, expect, it } from 'vitest';
import { buildSearchText, listEntriesQuerySchema, normalizeTerm, updateEntrySchema } from './vocabulary.js';

describe('vocabulary schemas', () => {
  it('parses list queries with comma-separated filters and defaults', () => {
    const q = listEntriesQuerySchema.parse({ category: 'phrasal_verbs,expressions', status: 'learning', limit: '50' });
    expect(q).toMatchObject({ category: ['phrasal_verbs', 'expressions'], status: ['learning'], limit: 50, sort: 'created_desc', collection: 'all' });
    expect(listEntriesQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
    expect(listEntriesQuerySchema.safeParse({ category: 'nouns' }).success).toBe(false);
    expect(listEntriesQuerySchema.safeParse({ userId: 'x' }).success).toBe(false);
  });

  it('rejects empty or category-changing updates', () => {
    expect(updateEntrySchema.safeParse({}).success).toBe(false);
    expect(updateEntrySchema.safeParse({ category: 'expressions' }).success).toBe(false);
    expect(updateEntrySchema.safeParse({ term: 'take off' }).success).toBe(true);
  });

  it('normalises terms and builds search text from nested data', () => {
    expect(normalizeTerm('  Carry   OUT ')).toBe('carry out');
    const s = buildSearchText('Carry out', { meaningFa: 'انجام دادن', synonyms: ['Perform'] }, ['work']);
    expect(s).toContain('carry out');
    expect(s).toContain('انجام دادن');
    expect(s).toContain('perform');
    expect(s).toContain('work');
  });
});
