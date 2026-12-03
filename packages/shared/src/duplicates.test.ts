import { describe, expect, it } from 'vitest';
import { duplicateJudgementSchema, matchKey, mergeEntryData } from './duplicates.js';

describe('matchKey (D-054)', () => {
  it('unifies tense, case and punctuation', () => {
    const k = matchKey('break the ice');
    expect(matchKey('Broke the ice!')).toBe(k);
    expect(matchKey('breaking the ice')).toBe(k);
    expect(matchKey('breaks the ice.')).toBe(k);
  });
  it('unifies contractions, placeholders, possessives and a leading "to"', () => {
    expect(matchKey("don't give up")).toBe(matchKey('do not give up'));
    expect(matchKey('to put sth off')).toBe(matchKey('put something off'));
    expect(matchKey('lose my temper')).toBe(matchKey("lose one's temper"));
    expect(matchKey('get along with somebody')).toBe(matchKey('got along with someone'));
    expect(matchKey('making up')).toBe(matchKey('make up'));
    expect(matchKey('running late')).toBe(matchKey('run late'));
  });
  it('keeps different items apart', () => {
    expect(matchKey('put off')).not.toBe(matchKey('put on'));
    expect(matchKey('break the ice')).not.toBe(matchKey('break the bank'));
    expect(matchKey('to')).toBe('to');
  });
  it('validates AI judgements', () => {
    expect(duplicateJudgementSchema.safeParse({ judgements: [{ id: 'a', same: true }] }).success).toBe(true);
    expect(duplicateJudgementSchema.safeParse({ judgements: [{ id: 'a', same: 'yes' }] }).success).toBe(false);
  });

  it('merges only into empty fields the target has (D-055)', () => {
    const r = mergeEntryData({ meaningFa: 'mine', example: '' }, { meaningFa: 'theirs', example: 'An example.', notes: 'x', extra: 'y' }, ['meaningFa', 'example', 'notes']);
    expect(r.data).toEqual({ meaningFa: 'mine', example: 'An example.', notes: 'x' });
    expect(r.filled).toEqual(['example', 'notes']);
  });
});
