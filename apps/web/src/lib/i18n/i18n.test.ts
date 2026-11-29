import { CATEGORY_SLUGS, categoryFields } from '@vocab/shared';
import { describe, expect, it } from 'vitest';
import { en } from './en';
import { fa } from './fa';
import { issueMessage, serverFieldMessage } from './messages';
import { formatters } from './config';

/** Every leaf (string or function) path in a dictionary. */
function leaves(o: unknown, prefix = ''): string[] {
  if (typeof o === 'string' || typeof o === 'function') return [prefix];
  if (Array.isArray(o)) return [`${prefix}[${o.length}]`];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe('dictionaries', () => {
  it('Persian has exactly the English keys', () => {
    expect(leaves(fa).sort()).toEqual(leaves(en).sort());
  });

  it('has no empty strings', () => {
    for (const d of [en, fa]) {
      const walk = (o: unknown): void => {
        if (typeof o === 'string') expect(o.trim()).not.toBe('');
        else if (o && typeof o === 'object') Object.values(o).forEach(walk);
      };
      walk(d);
    }
  });

  it('labels every category field in both languages', () => {
    for (const slug of CATEGORY_SLUGS) for (const f of categoryFields(slug)) {
      expect(en.fields[f], f).toBeTruthy();
      expect(fa.fields[f], f).toBeTruthy();
    }
  });

  it('formats numbers and calendar days per locale', () => {
    expect(formatters('fa').num(12)).toBe('۱۲');
    expect(formatters('en').day('2026-12-20')).toBe('Dec 20');
    expect(formatters('fa').day('2026-12-20')).toMatch(/[۰-۹]/);
  });

  it('translates validation messages', () => {
    expect(issueMessage({ code: 'too_small', message: 'x', minimum: 10, type: 'string' }, fa)).toBe('دست‌کم ۱۰ نویسه وارد کنید.');
    expect(issueMessage({ code: 'invalid_string', message: 'x', validation: 'email' }, en)).toBe('Enter a valid email address.');
    expect(serverFieldMessage('Use at least 10 characters', en)).toBe('Use at least 10 characters.');
    expect(serverFieldMessage('Something odd', fa)).toBe(fa.errors.field.invalid);
  });
});
