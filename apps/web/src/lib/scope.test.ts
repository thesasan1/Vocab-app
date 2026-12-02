import { describe, expect, it } from 'vitest';
import { isWhole, scopeFromParams, scopeHref, scopeToApiQuery, scopeToBody } from './scope';

const A = '11111111-1111-4111-8111-111111111111';

describe('url scope', () => {
  it('reads and ignores junk', () => {
    const s = scopeFromParams(new URLSearchParams(`collection=${A},nope&nested=false&category=phrasal_verbs,x&focus=weird`));
    expect(s).toEqual({ collectionIds: [A], nested: false, category: ['phrasal_verbs'], focus: 'all' });
    expect(isWhole(scopeFromParams(new URLSearchParams('')))).toBe(true);
  });
  it('round-trips to the API and back to a link', () => {
    const s = scopeFromParams(new URLSearchParams(`collection=${A}&focus=overdue`));
    expect(scopeToApiQuery(s)).toBe(`collectionIds=${A}&focus=overdue`);
    expect(scopeToBody(s)).toEqual({ collectionIds: [A], nested: true, focus: 'overdue' });
    expect(scopeHref('/review', s)).toBe(`/review?collection=${A}&focus=overdue`);
    expect(scopeToBody(scopeFromParams(new URLSearchParams()))).toBeUndefined();
  });
});
