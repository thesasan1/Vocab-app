import { describe, expect, it } from 'vitest';
import { createEntrySchema, categoryFields, parseCategoryData, tagSchema } from './categories.js';
import { fieldsToGenerate, mergeSuggestions, validateAiSuggestions } from './ai.js';

describe('category schemas', () => {
  it('accepts valid phrasal verb data and rejects unknown fields', () => {
    expect(parseCategoryData('phrasal_verbs', { meaningFa: 'انجام دادن', transitivity: 'transitive', separability: 'separable' })).toBeTruthy();
    expect(() => parseCategoryData('phrasal_verbs', { foo: 'bar' })).toThrow();
    expect(() => parseCategoryData('expressions', { register: 'slangy' })).toThrow();
  });

  it('discriminates create input by category', () => {
    const ok = createEntrySchema.parse({ category: 'common_mistakes', term: 'He go to school.', data: { correctSentence: 'He goes to school.' } });
    expect(ok.tags).toEqual([]);
    expect(() => createEntrySchema.parse({ category: 'expressions', term: '', data: {} })).toThrow();
    expect(() => createEntrySchema.parse({ category: 'expressions', term: 'x', data: { correctSentence: 'y' } })).toThrow();
  });

  it('normalizes tags', () => {
    expect(tagSchema.parse('  Business ')).toBe('business');
    expect(() => tagSchema.parse('#bad')).toThrow();
    expect(tagSchema.parse('سفر')).toBe('سفر');
  });
});

describe('AI output validation', () => {
  it('keeps valid fields and rejects invalid or unknown ones independently', () => {
    const r = validateAiSuggestions('phrasal_verbs', {
      meaningFa: 'انجام دادن',
      transitivity: 'sometimes',
      hacker: '<script>',
      synonyms: ['perform', 'conduct'],
      _ambiguity: 'Also means "survive" in some contexts.',
    });
    expect(r.suggestions).toEqual({ meaningFa: 'انجام دادن', synonyms: ['perform', 'conduct'] });
    expect(r.rejected.map((x) => x.field).sort()).toEqual(['hacker', 'transitivity']);
    expect(r.ambiguity).toMatch(/survive/);
  });

  it('rejects non-object responses', () => {
    expect(validateAiSuggestions('expressions', '["x"]').rejected[0]!.field).toBe('*');
    expect(validateAiSuggestions('expressions', null).suggestions).toEqual({});
  });

  it('restricts to requested fields', () => {
    const r = validateAiSuggestions('expressions', { meaningEn: 'a', example: 'b' }, { allowedFields: ['example'] });
    expect(r.suggestions).toEqual({ example: 'b' });
  });

  it('never overwrites user-entered values without consent', () => {
    const m = mergeSuggestions({ meaningEn: 'mine', example: '' }, { meaningEn: 'ai', example: 'ai ex' });
    expect(m.merged).toEqual({ meaningEn: 'mine', example: 'ai ex' });
    expect(m.protectedFields).toEqual(['meaningEn']);
    expect(mergeSuggestions({ meaningEn: 'mine' }, { meaningEn: 'ai' }, ['meaningEn']).merged.meaningEn).toBe('ai');
  });

  it('computes fields to generate for hybrid mode', () => {
    const f = fieldsToGenerate('expressions', { meaningEn: 'x', notes: '' });
    expect(f).not.toContain('meaningEn');
    expect(f).toContain('notes');
    expect(f.length).toBe(categoryFields('expressions').length - 1);
    expect(fieldsToGenerate('expressions', { meaningEn: 'x' }, ['meaningEn', 'bogus'])).toEqual(['meaningEn']);
  });
});
