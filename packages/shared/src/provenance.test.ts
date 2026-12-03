import { describe, expect, it } from 'vitest';
import { parseFieldSources, sourcesOnCreate, sourcesOnUpdate } from './provenance.js';

describe('field provenance (D-053)', () => {
  it('marks accepted, edited and typed fields on create', () => {
    expect(sourcesOnCreate({ meaningEn: 'to delay', meaningFa: 'عقب انداختن', examples: ['a', 'b'], notes: '' }, { meaningEn: 'to delay ', meaningFa: 'به تعویق', examples: ['a', 'b'] })).toEqual({
      meaningEn: 'ai',
      meaningFa: 'ai_edited',
      examples: 'ai',
    });
    expect(sourcesOnCreate({ meaningEn: 'x' })).toEqual({ meaningEn: 'user' });
  });

  it('tracks edits and keeps unchanged sources', () => {
    const r = sourcesOnUpdate(
      { meaningEn: 'to delay', meaningFa: 'x', notes: 'n' },
      { meaningEn: 'to postpone', meaningFa: 'x', register: 'informal' },
      { meaningEn: 'ai', meaningFa: 'user', notes: 'user' },
      { register: 'informal' },
    );
    expect(r.sources).toEqual({ meaningEn: 'ai_edited', meaningFa: 'user', register: 'ai' });
    expect(r.changes).toEqual([
      { field: 'meaningEn', from: 'to delay', to: 'to postpone' },
      { field: 'notes', from: 'n', to: null },
      { field: 'register', from: null, to: 'informal' },
    ]);
  });

  it('parses stored sources defensively', () => {
    expect(parseFieldSources({ a: 'ai', b: 'robot', c: 1 })).toEqual({ a: 'ai' });
    expect(parseFieldSources(null)).toEqual({});
  });
});
