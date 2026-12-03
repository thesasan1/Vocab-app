import { describe, expect, it } from 'vitest';
import { contextFromPath, linkHref } from './assistant';

const id = '11111111-1111-4111-8111-111111111111';

describe('assistant helpers (D-059)', () => {
  it('reads the entry or collection from the page URL', () => {
    expect(contextFromPath(`/notebook/${id}`)).toEqual({ path: `/notebook/${id}`, entryId: id });
    expect(contextFromPath(`/notebook/${id}/edit`)).toMatchObject({ entryId: id });
    expect(contextFromPath(`/collections/${id}`)).toEqual({ path: `/collections/${id}`, collectionId: id });
    expect(contextFromPath('/notebook/new')).toEqual({ path: '/notebook/new' });
  });

  it('builds review and practice links for a scope', () => {
    expect(linkHref({ type: 'link', kind: 'review', collectionId: id, focus: 'overdue' })).toBe(`/review?collection=${id}&focus=overdue`);
    expect(linkHref({ type: 'link', kind: 'practice' })).toBe('/practice');
  });
});
