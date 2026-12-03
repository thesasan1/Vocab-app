import { CATEGORY_SLUGS, categoryFields, createEntrySchema } from '@vocab/shared';
import { describe, expect, it } from 'vitest';
import { formatters } from './i18n/config';
import { en } from './i18n/en';
import { fa } from './i18n/fa';
import { CATEGORY_FIELDS, dueLabel, entrySummary, eventLabel, filtersFromParams, filtersToParams, fromEntryData, parseTags, toEntryData } from './vocabulary';

describe('category field config', () => {
  it.each(CATEGORY_SLUGS)('covers exactly the shared schema fields for %s', (slug) => {
    expect(CATEGORY_FIELDS[slug].map((f) => f.name).sort()).toEqual(categoryFields(slug).sort());
  });

  it('produces data the shared create schema accepts', () => {
    const data = toEntryData('phrasal_verbs', { meaningFa: ' به تعویق انداختن ', example: 'We put off the meeting.', synonyms: 'postpone\n\n delay ', separability: 'separable', notes: '   ' });
    expect(data).toEqual({ meaningFa: 'به تعویق انداختن', example: 'We put off the meeting.', synonyms: ['postpone', 'delay'], separability: 'separable' });
    expect(createEntrySchema.safeParse({ category: 'phrasal_verbs', term: 'put off', data }).success).toBe(true);
  });

  it('round-trips form values', () => {
    const data = { meaningEn: 'very easy', commonCombinations: ['a piece of cake'] };
    expect(toEntryData('expressions', fromEntryData('expressions', data))).toEqual(data);
  });
});

describe('helpers', () => {
  it('parses tags into unique lowercase values', () => {
    expect(parseTags('Work, travel,\nwork ,  ')).toEqual(['work', 'travel']);
  });

  it('summarises entries by category', () => {
    expect(entrySummary({ category: 'expressions', data: { meaningEn: 'easy', meaningFa: 'آسان' } })).toEqual({ text: 'آسان', fa: true });
    expect(entrySummary({ category: 'common_mistakes', data: { correctSentence: 'I am bored.' } })).toEqual({ text: 'I am bored.', fa: false });
    expect(entrySummary({ category: 'expressions', data: {} })).toBeNull();
  });

  it('labels due dates relative to today', () => {
    const r = (dueOn: string) => ({ dueOn, targetOn: dueOn, stage: 1, kind: 'main', cycleKind: 'active', isRecovery: false, isDue: false, isOverdue: false });
    const f = formatters('en');
    expect(dueLabel(r('2026-11-29'), '2026-11-29', en, f)).toBe('Due today');
    expect(dueLabel(r('2026-11-26'), '2026-11-29', en, f)).toBe('Overdue by 3 days');
    expect(dueLabel(r('2026-11-30'), '2026-11-29', en, f)).toBe('Due tomorrow');
    expect(dueLabel(r('2026-12-02'), '2026-11-29', en, f)).toBe('Due in 3 days');
    expect(dueLabel(r('2026-12-20'), '2026-11-29', en, f)).toBe('Due Dec 20');
    // Persian: Persian digits
    expect(dueLabel(r('2026-11-26'), '2026-11-29', fa, formatters('fa'))).toBe('۳ روز عقب‌افتاده');
  });

  it('labels timeline events in both languages', () => {
    expect(eventLabel('review_recorded', { outcome: 'forgotten' }, en)).toBe('Reviewed: Forgotten');
    expect(eventLabel('entry_edited', { fields: ['term', 'data'], changes: [{ field: 'term', from: 'a', to: 'b' }, { field: 'meaningEn', from: null, to: 'x' }] }, en)).toBe('Edited: Term, Meaning (English)');
    expect(eventLabel('entry_edited', { fields: ['data'] }, en)).toBe('Edited');
    expect(eventLabel('mastery_confirmed', {}, fa)).toBe('تسلط تأیید شد');
    expect(eventLabel('something_new', {}, en)).toBe('something new');
  });

  it('keeps only valid, non-default filters in the URL', () => {
    const f = filtersFromParams(new URLSearchParams('q=cake&collection=archive&category=bogus&sort=term_asc&status=difficult'));
    expect(f).toMatchObject({ q: 'cake', collection: 'archive', category: '', sort: 'term_asc', status: 'difficult' });
    expect(filtersToParams(f).toString()).toBe('q=cake&collection=archive&status=difficult&sort=term_asc');
  });
});
