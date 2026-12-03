import { describe, expect, it } from 'vitest';
import { meaningField, readyToApprove, type InboxItemDto } from './inbox';

const item = (o: Partial<InboxItemDto>): InboxItemDto => ({ id: 'x', captureId: null, status: 'pending', category: 'expressions', term: 't', data: {}, sentence: null, lowConfidence: false, confident: false, source: 'capture', autoApproved: false, userEdited: false, collectionIds: [], sourceTitle: null, duplicateOf: null, entryId: null, ...o });

describe('inbox helpers', () => {
  it('approves all only what needs no decision', () => {
    expect(readyToApprove([item({ id: 'a' }), item({ id: 'b', category: null }), item({ id: 'c', duplicateOf: { id: 'e', term: 't' } }), item({ id: 'd', status: 'approved' })])).toEqual(['a']);
    expect(readyToApprove([item({ id: 'a' }), item({ id: 'b', confident: true })], true)).toEqual(['b']);
  });
  it('picks the field to show per category', () => {
    expect(meaningField('common_mistakes')).toBe('correctSentence');
    expect(meaningField('phrasal_verbs')).toBe('meaningFa');
    expect(meaningField(null)).toBeNull();
  });
});
