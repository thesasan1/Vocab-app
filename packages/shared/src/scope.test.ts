import { describe, expect, it } from 'vitest';
import { isWholeScope, learningScopeSchema, scopeKey } from './scope.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('learning scope', () => {
  it('parses query strings and defaults', () => {
    const s = learningScopeSchema.parse({ collectionIds: `${B},${A}`, nested: 'false', category: 'phrasal_verbs' });
    expect(s).toEqual({ collectionIds: [B, A], nested: false, category: ['phrasal_verbs'], focus: 'all' });
    expect(learningScopeSchema.parse({})).toEqual({ nested: true, focus: 'all' });
    expect(learningScopeSchema.safeParse({ focus: 'later' }).success).toBe(false);
    expect(learningScopeSchema.safeParse({ collectionIds: 'nope' }).success).toBe(false);
  });
  it('gives equal scopes one key and the whole queue an empty key', () => {
    const p = (v: object) => learningScopeSchema.parse(v);
    expect(scopeKey(p({}))).toBe('');
    expect(isWholeScope(p({ nested: false }))).toBe(true);
    expect(scopeKey(p({ collectionIds: [A, B] }))).toBe(scopeKey(p({ collectionIds: [B, A, A] })));
    expect(scopeKey(p({ collectionIds: [A] }))).not.toBe(scopeKey(p({ collectionIds: [A], nested: false })));
    expect(scopeKey(p({ focus: 'overdue' }))).not.toBe('');
  });
});
